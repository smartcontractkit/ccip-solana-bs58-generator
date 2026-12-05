import { describe, it, expect } from 'vitest';
import { Connection, PublicKey } from '@solana/web3.js';
import { createHash } from 'crypto';
import { InstructionBuilder as BurnmintInstructionBuilder } from '../src/programs/burnmint-token-pool/instructions.js';
import { PROGRAM_REGISTRY } from '../src/types/program-registry.js';
import { getManagerForConnection, registerChainFamilies } from '../src/sdk/manager.js';
import {
  decodeChainConfigAccount,
  decodeChainConfigV2Account,
  decodeChainConfigOverrideAccount,
} from '../src/sdk/reads.js';
import {
  buildInitChainConfigV2,
  buildEditChainConfigV2,
  buildInitChainConfigOverride,
  buildSetChainConfigOverrideRateLimit,
  buildDeleteChainConfigOverride,
  buildWithdrawFeeTokens,
} from '../src/programs/shared/chain-config-v2.js';
import {
  buildSetPoolInterfaceImplementation,
  buildUpgradeTokenAdminRegistry,
} from '../src/programs/router/token-admin-registry-v2.js';
import type { SolanaTokenManager } from '@chainlink/ccip-sdk/cct/solana';

// Deterministic fixtures: any base58 keys work — the builders are pure functions of these inputs.
const MINT = new PublicKey('4zMMC9srt5Ri5X14GAgfs7Ff4h8h3fKf2cP3P5rJ8kNn');
const AUTHORITY = new PublicKey('2SGSoyjD1QLEpL8SsA2Zhc51jRCQPiZ6GjJWZGkvC3V3');
const NEW_ADMIN = new PublicKey('BPympxtoS3GZmNcGiTxqsH6kyRgKiS9QFjfviSLaqxRE');
const POOL_PROGRAM = new PublicKey('41FGToCmdaWa1dgZLKFAjvmx6e6AjVTX7SVRibvsMGVB'); // canonical burn-mint
const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ZERO = PublicKey.default;

const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';

const POOL_SIGNER = PublicKey.findProgramAddressSync(
  [Buffer.from('ccip_tokenpool_signer'), MINT.toBuffer()],
  POOL_PROGRAM
)[0];
const STATE_PDA = PublicKey.findProgramAddressSync(
  [Buffer.from('ccip_tokenpool_config'), MINT.toBuffer()],
  POOL_PROGRAM
)[0];

/**
 * A hand-encoded pool `state` account the SDK's Borsh coder can decode: the Anchor account
 * discriminator (sha256("account:State")[..8] — the SDK's anchor 0.29 PascalCases the name)
 * followed by `version u8` + `BaseConfig` per the IDL layout.
 */
function encodedStateAccount(): Buffer {
  const pk = (p: PublicKey) => p.toBuffer();
  const parts: Buffer[] = [
    Buffer.from([1]), // version u8
    pk(TOKEN_PROGRAM), // tokenProgram
    pk(MINT), // mint
    Buffer.from([6]), // decimals u8
    pk(POOL_SIGNER), // poolSigner
    pk(POOL_SIGNER), // poolTokenAccount (placeholder)
    pk(ZERO), // owner
    pk(AUTHORITY), // proposedOwner — acceptPoolOwnership validates a pending proposal exists
    pk(ZERO), // rateLimitAdmin
    pk(ZERO), // routerOnrampAuthority
    pk(ZERO), // router
    pk(ZERO), // rebalancer
    Buffer.from([0]), // canAcceptLiquidity
    Buffer.from([0]), // listEnabled
    (() => {
      const len = Buffer.alloc(4);
      len.writeUInt32LE(0); // allowList: empty vec
      return len;
    })(),
    pk(ZERO), // rmnRemote
  ];
  const disc = createHash('sha256').update('account:State').digest().subarray(0, 8);
  return Buffer.concat([disc, ...parts]);
}

/**
 * A Connection stubbed to satisfy everything the SDK touches while generating pool
 * instructions: genesis hash (network resolution), the pool state account (program
 * resolution + config decode), and a simulated `typeAndVersion` view (Anchor's
 * simulationProvider resolves views via `Program return:` logs).
 */
function stubbedConnection(): Connection {
  const stateData = encodedStateAccount();
  const typeVersionStr = 'burn-mint 1.6.4';
  const borshStr = Buffer.concat([
    Buffer.from([typeVersionStr.length, 0, 0, 0]),
    Buffer.from(typeVersionStr),
  ]);
  const returnLog = `Program return: ${POOL_PROGRAM.toBase58()} ${borshStr.toString('base64')}`;

  const conn = new Connection('https://example.invalid');
  // @ts-expect-error test stub replaces the live RPC method
  conn.getGenesisHash = async () => DEVNET_GENESIS;
  // @ts-expect-error test stub replaces the live RPC method
  conn.getAccountInfo = async (pubkey: PublicKey) =>
    pubkey.equals(STATE_PDA) ? { data: stateData, owner: POOL_PROGRAM, lamports: 1 } : null;
  // @ts-expect-error test stub replaces the live RPC method
  conn.getMultipleAccountsInfo = async (pubkeys: PublicKey[]) =>
    pubkeys.map(p =>
      p.equals(STATE_PDA) ? { data: stateData, owner: POOL_PROGRAM, lamports: 1 } : null
    );
  // @ts-expect-error test stub replaces the live RPC method
  conn.simulateTransaction = async () => ({
    value: {
      err: null,
      logs: ['Program log: Instruction: typeAndVersion', returnLog],
      unitsConsumed: 1000,
      returnData: { data: borshStr.toString('base64'), programId: POOL_PROGRAM.toBase58() },
    },
    raw: ['Program log: Instruction: typeAndVersion', returnLog],
  });
  return conn;
}

/** Serialize an instruction to a comparable form: program, ordered account metas, data hex. */
function fingerprint(ix: {
  programId: PublicKey;
  keys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[];
  data: Buffer;
}) {
  return {
    programId: ix.programId.toBase58(),
    keys: ix.keys.map(k => ({
      pubkey: k.pubkey.toBase58(),
      isSigner: k.isSigner,
      isWritable: k.isWritable,
    })),
    data: ix.data.toString('hex'),
  };
}

function oldBurnmintBuilder(): BurnmintInstructionBuilder {
  return new BurnmintInstructionBuilder(
    POOL_PROGRAM,
    PROGRAM_REGISTRY['burnmint-token-pool'].idl as never
  );
}

/** Assert the SDK's single instruction equals the manual builder's, byte for byte. */
async function expectSdkParity(
  sdkCall: (manager: SolanaTokenManager) => Promise<{ instructions: unknown[] }>,
  oldIx: {
    programId: PublicKey;
    keys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[];
    data: Buffer;
  }
): Promise<void> {
  const manager = await getManagerForConnection(stubbedConnection());
  const unsigned = await sdkCall(manager);
  expect(unsigned.instructions).toHaveLength(1);
  expect(fingerprint(unsigned.instructions[0] as Parameters<typeof fingerprint>[0])).toEqual(
    fingerprint(oldIx)
  );
}

describe('SDK vs manual builder parity: setRateLimitAdmin', () => {
  it('produces byte-identical instructions (accounts, order, flags, data)', async () => {
    const oldIx = await oldBurnmintBuilder().setRateLimitAdmin(MINT, AUTHORITY, NEW_ADMIN);
    await expectSdkParity(
      m =>
        m.generateUnsignedSetRateLimitAdmin({
          payer: AUTHORITY.toBase58(),
          authority: AUTHORITY.toBase58(),
          tokenAddress: MINT.toBase58(),
          newRateLimitAdmin: NEW_ADMIN.toBase58(),
          poolProgramAddress: POOL_PROGRAM.toBase58(),
        }),
      oldIx
    );
  });

  it('derives the same state PDA the old builder used', async () => {
    const manager = await getManagerForConnection(stubbedConnection());
    const unsigned = await manager.generateUnsignedSetRateLimitAdmin({
      payer: AUTHORITY.toBase58(),
      authority: AUTHORITY.toBase58(),
      tokenAddress: MINT.toBase58(),
      newRateLimitAdmin: NEW_ADMIN.toBase58(),
      poolProgramAddress: POOL_PROGRAM.toBase58(),
    });
    expect(unsigned.instructions[0].keys[0].pubkey.equals(STATE_PDA)).toBe(true);
  });
});

describe('SDK vs manual builder parity: pool ownership + allowlist', () => {
  it('acceptPoolOwnership matches', async () => {
    const oldIx = await oldBurnmintBuilder().acceptOwnership(MINT, AUTHORITY);
    await expectSdkParity(
      m =>
        m.generateUnsignedAcceptPoolOwnership({
          payer: AUTHORITY.toBase58(),
          authority: AUTHORITY.toBase58(),
          tokenAddress: MINT.toBase58(),
          poolProgramAddress: POOL_PROGRAM.toBase58(),
        }),
      oldIx
    );
  });

  it('transferPoolOwnership matches', async () => {
    const oldIx = await oldBurnmintBuilder().transferOwnership(MINT, AUTHORITY, NEW_ADMIN);
    await expectSdkParity(
      m =>
        m.generateUnsignedTransferPoolOwnership({
          payer: AUTHORITY.toBase58(),
          authority: AUTHORITY.toBase58(),
          tokenAddress: MINT.toBase58(),
          newOwner: NEW_ADMIN.toBase58(),
          poolProgramAddress: POOL_PROGRAM.toBase58(),
        }),
      oldIx
    );
  });

  it('configureAllowList matches', async () => {
    const ADD = [new PublicKey('2SGSoyjD1QLEpL8SsA2Zhc51jRCQPiZ6GjJWZGkvC3V3')];
    const oldIx = await oldBurnmintBuilder().configureAllowList(MINT, AUTHORITY, ADD, true);
    await expectSdkParity(
      m =>
        m.generateUnsignedConfigureAllowlist({
          payer: AUTHORITY.toBase58(),
          authority: AUTHORITY.toBase58(),
          tokenAddress: MINT.toBase58(),
          poolProgramAddress: POOL_PROGRAM.toBase58(),
          add: ADD.map(a => a.toBase58()),
          enabled: true,
        }),
      oldIx
    );
  });

  it('removeFromAllowList matches', async () => {
    const REMOVE = [new PublicKey('2SGSoyjD1QLEpL8SsA2Zhc51jRCQPiZ6GjJWZGkvC3V3')];
    const oldIx = await oldBurnmintBuilder().removeFromAllowList(MINT, AUTHORITY, REMOVE);
    await expectSdkParity(
      m =>
        m.generateUnsignedRemoveFromAllowlist({
          payer: AUTHORITY.toBase58(),
          authority: AUTHORITY.toBase58(),
          tokenAddress: MINT.toBase58(),
          poolProgramAddress: POOL_PROGRAM.toBase58(),
          remove: REMOVE.map(a => a.toBase58()),
        }),
      oldIx
    );
  });
});

describe('SDK vs manual builder parity: chain config family', () => {
  const SELECTOR = 16015286601757825753n; // Ethereum Sepolia
  const REMOTE_TOKEN_HEX = '0x1234567890123456789012345678901234567890';

  it('deleteChainConfig matches', async () => {
    const oldIx = await oldBurnmintBuilder().deleteChainConfig(MINT, AUTHORITY, SELECTOR);
    await expectSdkParity(
      m =>
        m.generateUnsignedDeleteChainRemoteConfig({
          payer: AUTHORITY.toBase58(),
          authority: AUTHORITY.toBase58(),
          tokenAddress: MINT.toBase58(),
          poolProgramAddress: POOL_PROGRAM.toBase58(),
          remoteChainSelector: SELECTOR,
        }),
      oldIx
    );
  });

  it('initChainRemoteConfig matches (empty pool list)', async () => {
    // Old builder takes bare hex; the CLI re-prefixes 0x for the SDK (toRemoteSdkAddress).
    await registerChainFamilies(); // parseRemoteAddress needs the remote family registered
    const oldIx = await oldBurnmintBuilder().initChainRemoteConfig(
      MINT,
      AUTHORITY,
      SELECTOR,
      [],
      REMOTE_TOKEN_HEX.replace('0x', ''),
      18
    );
    await expectSdkParity(
      m =>
        m.generateUnsignedInitChainRemoteConfig({
          payer: AUTHORITY.toBase58(),
          authority: AUTHORITY.toBase58(),
          tokenAddress: MINT.toBase58(),
          poolProgramAddress: POOL_PROGRAM.toBase58(),
          remoteChainSelector: SELECTOR,
          remoteTokenAddress: REMOTE_TOKEN_HEX,
          remoteTokenDecimals: 18,
        }),
      oldIx
    );
  });

  it('appendRemotePoolAddresses matches', async () => {
    await registerChainFamilies(); // parseRemoteAddress needs the remote family registered
    const POOLS = ['0x2345678901234567890123456789012345678901'];
    const oldIx = await oldBurnmintBuilder().appendRemotePoolAddresses(
      MINT,
      AUTHORITY,
      SELECTOR,
      POOLS.map(p => p.replace('0x', ''))
    );
    await expectSdkParity(
      m =>
        m.generateUnsignedAppendRemotePoolAddresses({
          payer: AUTHORITY.toBase58(),
          authority: AUTHORITY.toBase58(),
          tokenAddress: MINT.toBase58(),
          poolProgramAddress: POOL_PROGRAM.toBase58(),
          remoteChainSelector: SELECTOR,
          remotePoolAddresses: POOLS,
        }),
      oldIx
    );
  });
});

describe('SDK vs manual builder parity: initialize (pool)', () => {
  it('deployTokenPool plain initialize matches', async () => {
    const oldIx = await oldBurnmintBuilder().initialize(MINT, AUTHORITY);
    await expectSdkParity(
      m =>
        m.generateUnsignedDeployTokenPool({
          payer: AUTHORITY.toBase58(),
          authority: AUTHORITY.toBase58(),
          tokenAddress: MINT.toBase58(),
          poolType: 'burn-mint',
          poolProgramAddress: POOL_PROGRAM.toBase58(),
        }),
      oldIx
    );
  });
});

describe('SDK chain-config decode parity', () => {
  // A ChainConfig account encoded exactly as the CLI's manual deserializer reads it:
  // the Anchor discriminator (sha256("account:ChainConfig")[..8] — the SDK's anchor 0.29
  // PascalCases the account name) followed by RemoteConfig + two RateLimitTokenBuckets.
  function encodedChainConfigAccount(): Buffer {
    const poolAddr = Buffer.from('11'.repeat(32), 'hex');
    const tokenAddr = Buffer.from('22'.repeat(20), 'hex');
    const bucket = (
      tokens: bigint,
      lastUpdated: bigint,
      enabled: boolean,
      capacity: bigint,
      rate: bigint
    ) => {
      const b = Buffer.alloc(33);
      b.writeBigUInt64LE(tokens, 0);
      b.writeBigUInt64LE(lastUpdated, 8);
      b.writeUInt8(enabled ? 1 : 0, 16);
      b.writeBigUInt64LE(capacity, 17);
      b.writeBigUInt64LE(rate, 25);
      return b;
    };
    const body = Buffer.concat([
      Buffer.from([2, 0, 0, 0]), // poolAddresses: 2 entries
      Buffer.from([32, 0, 0, 0]),
      poolAddr,
      Buffer.from([32, 0, 0, 0]),
      poolAddr,
      Buffer.from([20, 0, 0, 0]),
      tokenAddr, // tokenAddress
      Buffer.from([6]), // decimals
      bucket(1000n, 1700000000n, true, 10000n, 5n), // inbound
      bucket(2000n, 1700000001n, false, 20000n, 7n), // outbound
    ]);
    const disc = createHash('sha256').update('account:ChainConfig').digest().subarray(0, 8);
    return Buffer.concat([disc, body]);
  }

  it('decodes the full on-chain shape the CLI displays (decimals, lastUpdated, enabled)', () => {
    const decoded = decodeChainConfigAccount(encodedChainConfigAccount());
    expect(decoded).toEqual({
      base: {
        remote: {
          poolAddresses: [
            { address: `0x${'11'.repeat(32)}`, length: 32 },
            { address: `0x${'11'.repeat(32)}`, length: 32 },
          ],
          tokenAddress: { address: `0x${'22'.repeat(20)}`, length: 20 },
          decimals: 6,
        },
        inboundRateLimit: {
          tokens: 1000n,
          lastUpdated: 1700000000n,
          config: { enabled: true, capacity: 10000n, rate: 5n },
        },
        outboundRateLimit: {
          tokens: 2000n,
          lastUpdated: 1700000001n,
          config: { enabled: false, capacity: 20000n, rate: 7n },
        },
      },
    });
  });

  it('rejects data with an unknown discriminator (falls back locally in the command)', () => {
    const garbage = Buffer.alloc(64, 0xab);
    expect(() => decodeChainConfigAccount(garbage)).toThrow();
  });
});

// ── CCIP 2.0 parity ────────────────────────────────────────────────────────────
//
// The 2.0 SDK operations resolve the pool program (state account + typeAndVersion reporting a
// 2.x program) and, for init_chain_config_v2, the mint account (token-program resolution). The
// stub below serves both, plus a ChainConfigV2 account for edit's keep-current read.

const CCV_A = new PublicKey('BPympxtoS3GZmNcGiTxqsH6kyRgKiS9QFjfviSLaqxRE');
const CCV_B = new PublicKey('9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdAVoEe7iSSSS');
const RECIPIENT = new PublicKey('Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS');
const REMOTE_SELECTOR = 16015286601757825753n; // Ethereum Sepolia

const CHAIN_CONFIG_V2_PDA = PublicKey.findProgramAddressSync(
  [
    Buffer.from('ccip_tokenpool_chainconfig_2_0'),
    (() => {
      const b = Buffer.alloc(8);
      b.writeBigUInt64LE(REMOTE_SELECTOR);
      return b;
    })(),
    MINT.toBuffer(),
  ],
  POOL_PROGRAM
)[0];

/** A 2.0 pool's `state` account — same layout as the 1.6 one the earlier stubs use. */
function encodedV2StateAccount(): Buffer {
  return encodedStateAccount();
}

/** A `ChainConfigV2` account: discriminator + bump + version + selector + mint + the 3 sections. */
function encodedChainConfigV2Account(): Buffer {
  const u64 = (v: bigint) => {
    const b = Buffer.alloc(8);
    b.writeBigUInt64LE(v);
    return b;
  };
  const u32 = (v: number) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(v);
    return b;
  };
  const u16 = (v: number) => {
    const b = Buffer.alloc(2);
    b.writeUInt16LE(v);
    return b;
  };
  const vec = (items: Buffer[]) => Buffer.concat([u32(items.length), ...items]);

  const body = Buffer.concat([
    Buffer.from([254]), // bump
    Buffer.from([1]), // version
    u64(REMOTE_SELECTOR),
    MINT.toBuffer(),
    u16(1),
    u16(10), // allowedFinalityConfig: flags=1 (safe), depth=10
    u32(90_000), // destGasOverhead (CrossChainGas newtype)
    u32(32), // destBytesOverhead
    u32(50), // finalityFee (UsdCents newtype)
    u32(100), // fastFinalityFee
    u16(250), // finalityBpsFee
    u16(100), // fastFinalityBpsFee
    Buffer.from([1]), // isEnabled
    u64(1_000_000n), // ccv thresholdAmount
    vec([CCV_A.toBuffer()]), // outboundCcvs
    vec([]), // thresholdOutboundCcvs
    vec([CCV_A.toBuffer()]), // inboundCcvs
    vec([]), // thresholdInboundCcvs
  ]);
  const disc = createHash('sha256').update('account:ChainConfigV2').digest().subarray(0, 8);
  return Buffer.concat([disc, body]);
}

/**
 * A Connection stubbed for the 2.0 operations: devnet genesis, the pool state account, the mint
 * account (82-byte SPL layout owned by the token program), the lane's ChainConfigV2, and a
 * simulated `typeAndVersion` reporting a 2.x burnmint pool.
 */
function stubbedV2Connection(): Connection {
  const stateData = encodedV2StateAccount();
  const chainConfigV2Data = encodedChainConfigV2Account();
  const mintData = Buffer.alloc(82);
  const typeVersionStr = 'burnmint-token-pool 2.1.0';
  const borshStr = Buffer.concat([
    Buffer.from([typeVersionStr.length, 0, 0, 0]),
    Buffer.from(typeVersionStr),
  ]);
  const returnLog = `Program return: ${POOL_PROGRAM.toBase58()} ${borshStr.toString('base64')}`;

  const accountFor = (p: PublicKey) => {
    if (p.equals(STATE_PDA)) return { data: stateData, owner: POOL_PROGRAM, lamports: 1 };
    if (p.equals(MINT)) return { data: mintData, owner: TOKEN_PROGRAM, lamports: 1 };
    if (p.equals(CHAIN_CONFIG_V2_PDA))
      return { data: chainConfigV2Data, owner: POOL_PROGRAM, lamports: 1 };
    return null;
  };

  const conn = new Connection('https://example.invalid');
  // @ts-expect-error test stub replaces the live RPC method
  conn.getGenesisHash = async () => DEVNET_GENESIS;
  // @ts-expect-error test stub replaces the live RPC method
  conn.getAccountInfo = async (pubkey: PublicKey) => accountFor(pubkey);
  // @ts-expect-error test stub replaces the live RPC method
  conn.getMultipleAccountsInfo = async (pubkeys: PublicKey[]) => pubkeys.map(accountFor);
  // @ts-expect-error test stub replaces the live RPC method
  conn.simulateTransaction = async () => ({
    value: {
      err: null,
      logs: ['Program log: Instruction: typeVersion', returnLog],
      unitsConsumed: 1000,
      returnData: { data: borshStr.toString('base64'), programId: POOL_PROGRAM.toBase58() },
    },
    raw: ['Program log: Instruction: typeVersion', returnLog],
  });
  return conn;
}

/** The full ChainConfigV2 params every 2.0 parity case uses. */
const V2_CONFIG = {
  allowedFinality: { finalityDepth: 10, finalitySafe: true },
  tokenTransferFeeConfig: {
    destGasOverhead: 90_000,
    destBytesOverhead: 32,
    finalityFeeUSDCents: 50,
    fastFinalityFeeUSDCents: 100,
    finalityTransferFeeBps: 250,
    fastFinalityTransferFeeBps: 100,
    isEnabled: true,
  },
  ccvConfig: {
    outboundCCVs: [CCV_A.toBase58()],
    thresholdOutboundCCVs: [CCV_B.toBase58()],
    inboundCCVs: [CCV_A.toBase58()],
    thresholdInboundCCVs: [] as string[],
    thresholdAmount: 1_000_000n,
  },
};

const V2_LOCAL_CONFIG = {
  allowedFinalityConfig: { flags: 1, blockDepth: 10 },
  tokenTransferFeeConfig: {
    destGasOverhead: 90_000,
    destBytesOverhead: 32,
    finalityFee: 50,
    fastFinalityFee: 100,
    finalityBpsFee: 250,
    fastFinalityBpsFee: 100,
    isEnabled: true,
  },
  ccvConfig: {
    thresholdAmount: 1_000_000n,
    outboundCcvs: [CCV_A],
    thresholdOutboundCcvs: [CCV_B],
    inboundCcvs: [CCV_A],
    thresholdInboundCcvs: [] as PublicKey[],
  },
};

const v2Base = {
  payer: AUTHORITY.toBase58(),
  authority: AUTHORITY.toBase58(),
  tokenAddress: MINT.toBase58(),
  poolProgramAddress: POOL_PROGRAM.toBase58(),
  remoteChainSelector: REMOTE_SELECTOR,
};

describe('SDK vs manual builder parity: CCIP 2.0 chain config v2', () => {
  it('initChainConfigV2 matches (accounts, order, flags, data)', async () => {
    const manager = await getManagerForConnection(stubbedV2Connection());
    const unsigned = await manager.generateUnsignedInitChainConfigV2({ ...v2Base, ...V2_CONFIG });
    const localIx = await buildInitChainConfigV2(
      POOL_PROGRAM,
      AUTHORITY,
      { mint: MINT, remoteChainSelector: REMOTE_SELECTOR, ...V2_LOCAL_CONFIG },
      TOKEN_PROGRAM
    );
    expect(unsigned.instructions).toHaveLength(1);
    expect(fingerprint(unsigned.instructions[0])).toEqual(fingerprint(localIx));
  });

  it('editChainConfigV2 matches when every section is passed explicitly', async () => {
    const manager = await getManagerForConnection(stubbedV2Connection());
    const unsigned = await manager.generateUnsignedEditChainConfigV2({ ...v2Base, ...V2_CONFIG });
    const localIx = await buildEditChainConfigV2(POOL_PROGRAM, AUTHORITY, {
      mint: MINT,
      remoteChainSelector: REMOTE_SELECTOR,
      ...V2_LOCAL_CONFIG,
    });
    expect(unsigned.instructions).toHaveLength(1);
    expect(fingerprint(unsigned.instructions[0])).toEqual(fingerprint(localIx));
  });

  it('editChainConfigV2 keeps omitted sections from the on-chain config', async () => {
    const manager = await getManagerForConnection(stubbedV2Connection());
    // Only the CCV section passed: finality and fees must be carried over from the stubbed
    // ChainConfigV2 (flags=1/depth=10 and the enabled fee config above).
    const unsigned = await manager.generateUnsignedEditChainConfigV2({
      ...v2Base,
      ccvConfig: { outboundCCVs: [CCV_B.toBase58()] },
    });
    expect(unsigned.instructions).toHaveLength(1);
    const data = (unsigned.instructions[0] as { data: Buffer }).data;
    // The carried-over finality (flags=1, depth=10) sits right after mint+selector.
    const finalityOffset = 8 + 32 + 8;
    expect(data.readUInt16LE(finalityOffset)).toBe(1);
    expect(data.readUInt16LE(finalityOffset + 2)).toBe(10);
  });
});

describe('SDK vs manual builder parity: FTF rate-limit overrides', () => {
  const rl = { enabled: true, capacity: 1_000_000n, rate: 1_000n };

  it('initChainConfigOverride matches', async () => {
    const manager = await getManagerForConnection(stubbedV2Connection());
    const unsigned = await manager.generateUnsignedInitFastFinalityRateLimit({
      ...v2Base,
      inbound: rl,
      outbound: rl,
    });
    const localIx = await buildInitChainConfigOverride(POOL_PROGRAM, AUTHORITY, {
      remoteChainSelector: REMOTE_SELECTOR,
      mint: MINT,
      inbound: rl,
      outbound: rl,
    });
    expect(unsigned.instructions).toHaveLength(1);
    expect(fingerprint(unsigned.instructions[0])).toEqual(fingerprint(localIx));
  });

  it('setChainConfigOverrideRateLimit matches', async () => {
    const manager = await getManagerForConnection(stubbedV2Connection());
    const unsigned = await manager.generateUnsignedSetFastFinalityRateLimit({
      ...v2Base,
      inbound: rl,
      outbound: rl,
    });
    const localIx = await buildSetChainConfigOverrideRateLimit(POOL_PROGRAM, AUTHORITY, {
      remoteChainSelector: REMOTE_SELECTOR,
      mint: MINT,
      inbound: rl,
      outbound: rl,
    });
    expect(unsigned.instructions).toHaveLength(1);
    expect(fingerprint(unsigned.instructions[0])).toEqual(fingerprint(localIx));
  });

  it('deleteChainConfigOverride matches', async () => {
    const manager = await getManagerForConnection(stubbedV2Connection());
    const unsigned = await manager.generateUnsignedDeleteFastFinalityRateLimit(v2Base);
    const localIx = await buildDeleteChainConfigOverride(
      POOL_PROGRAM,
      AUTHORITY,
      REMOTE_SELECTOR,
      MINT
    );
    expect(unsigned.instructions).toHaveLength(1);
    expect(fingerprint(unsigned.instructions[0])).toEqual(fingerprint(localIx));
  });
});

describe('SDK vs manual builder parity: withdraw-fee-tokens', () => {
  it('the main instruction matches (the SDK prepends an idempotent ATA create)', async () => {
    const manager = await getManagerForConnection(stubbedV2Connection());
    const unsigned = await manager.generateUnsignedWithdrawFeeTokens({
      ...v2Base,
      feeTokenAddress: MINT.toBase58(),
      recipient: RECIPIENT.toBase58(),
      amount: 500n,
    });
    expect(unsigned.instructions).toHaveLength(2);
    const localIx = await buildWithdrawFeeTokens(
      POOL_PROGRAM,
      AUTHORITY,
      MINT,
      MINT,
      RECIPIENT,
      500n,
      TOKEN_PROGRAM
    );
    expect(fingerprint(unsigned.instructions[unsigned.mainIndex])).toEqual(fingerprint(localIx));
  });
});

describe('SDK vs manual builder parity: router token-admin-registry v2', () => {
  const ROUTER = new PublicKey('Ccip842gzYHhvdDkSyi2YVCoAWPbYJoApMFzSxQroE9C'); // devnet router

  /** A Connection stubbed for the router 2.0 ops: genesis + a simulated router typeAndVersion. */
  function stubbedRouterConnection(): Connection {
    const typeVersionStr = 'ccip-router 2.1.0';
    const borshStr = Buffer.concat([
      Buffer.from([typeVersionStr.length, 0, 0, 0]),
      Buffer.from(typeVersionStr),
    ]);
    const returnLog = `Program return: ${ROUTER.toBase58()} ${borshStr.toString('base64')}`;
    const conn = new Connection('https://example.invalid');
    // @ts-expect-error test stub replaces the live RPC method
    conn.getGenesisHash = async () => DEVNET_GENESIS;
    // @ts-expect-error test stub replaces the live RPC method
    conn.simulateTransaction = async () => ({
      value: {
        err: null,
        logs: ['Program log: Instruction: typeVersion', returnLog],
        unitsConsumed: 1000,
        returnData: { data: borshStr.toString('base64'), programId: ROUTER.toBase58() },
      },
      raw: ['Program log: Instruction: typeVersion', returnLog],
    });
    return conn;
  }

  it('setPoolInterfaceImplementation matches for interface 2', async () => {
    const manager = await getManagerForConnection(stubbedRouterConnection());
    const unsigned = await manager.generateUnsignedSetPoolInterfaceImplementation({
      payer: AUTHORITY.toBase58(),
      authority: AUTHORITY.toBase58(),
      tokenAddress: MINT.toBase58(),
      address: ROUTER.toBase58(),
      interfaceVersion: 2,
    });
    const localIx = await buildSetPoolInterfaceImplementation(
      ROUTER,
      AUTHORITY,
      MINT,
      2,
      'WithoutExtendedLookupTable'
    );
    expect(unsigned.instructions).toHaveLength(1);
    expect(fingerprint(unsigned.instructions[0])).toEqual(fingerprint(localIx));
  });

  it('setPoolInterfaceImplementation matches for interface 1', async () => {
    const manager = await getManagerForConnection(stubbedRouterConnection());
    const unsigned = await manager.generateUnsignedSetPoolInterfaceImplementation({
      payer: AUTHORITY.toBase58(),
      authority: AUTHORITY.toBase58(),
      tokenAddress: MINT.toBase58(),
      address: ROUTER.toBase58(),
      interfaceVersion: 1,
    });
    const localIx = await buildSetPoolInterfaceImplementation(
      ROUTER,
      AUTHORITY,
      MINT,
      1,
      'NoResolution'
    );
    expect(unsigned.instructions).toHaveLength(1);
    expect(fingerprint(unsigned.instructions[0])).toEqual(fingerprint(localIx));
  });

  it('upgradeTokenAdminRegistry matches (discriminator keeps its earlier from_v1 name)', async () => {
    const manager = await getManagerForConnection(stubbedRouterConnection());
    const unsigned = await manager.generateUnsignedUpgradeTokenAdminRegistry({
      payer: AUTHORITY.toBase58(),
      authority: AUTHORITY.toBase58(),
      tokenAddress: MINT.toBase58(),
      address: ROUTER.toBase58(),
    });
    const localIx = await buildUpgradeTokenAdminRegistry(ROUTER, AUTHORITY, MINT);
    expect(unsigned.instructions).toHaveLength(1);
    expect(fingerprint(unsigned.instructions[0])).toEqual(fingerprint(localIx));
  });
});

describe('SDK ChainConfigV2 / override decode parity', () => {
  it('decodes the full 2.0 config (finality, fees, CCV lists)', () => {
    const decoded = decodeChainConfigV2Account(encodedChainConfigV2Account());
    expect(decoded.version).toBe(1);
    expect(decoded.remoteChainSelector).toBe(REMOTE_SELECTOR);
    expect(decoded.mint).toBe(MINT.toBase58());
    expect(decoded.allowedFinalityConfig).toEqual({ flags: 1, blockDepth: 10 });
    expect(decoded.tokenTransferFeeConfig).toEqual({
      destGasOverhead: 90_000,
      destBytesOverhead: 32,
      finalityFee: 50,
      fastFinalityFee: 100,
      finalityBpsFee: 250,
      fastFinalityBpsFee: 100,
      isEnabled: true,
    });
    expect(decoded.ccvConfig).toEqual({
      thresholdAmount: 1_000_000n,
      outboundCcvs: [CCV_A.toBase58()],
      thresholdOutboundCcvs: [],
      inboundCcvs: [CCV_A.toBase58()],
      thresholdInboundCcvs: [],
    });
  });

  it('decodes an FTF ChainConfigOverride (rate-limit buckets)', () => {
    const u64 = (v: bigint) => {
      const b = Buffer.alloc(8);
      b.writeBigUInt64LE(v);
      return b;
    };
    const bucket = (
      tokens: bigint,
      lastUpdated: bigint,
      enabled: boolean,
      capacity: bigint,
      rate: bigint
    ) =>
      Buffer.concat([
        u64(tokens),
        u64(lastUpdated),
        Buffer.from([enabled ? 1 : 0]),
        u64(capacity),
        u64(rate),
      ]);
    // ChainConfigOverride: disc + bump + version + BaseOverrideConfig{selector, mint, inbound,
    // outbound, overrideType} — the enum variant sits at the END of the base struct.
    const body = Buffer.concat([
      Buffer.from([254]), // bump
      Buffer.from([1]), // version
      u64(REMOTE_SELECTOR),
      MINT.toBuffer(),
      bucket(1000n, 1700000000n, true, 10000n, 5n), // inbound
      bucket(2000n, 1700000001n, false, 20000n, 7n), // outbound
      Buffer.from([0]), // overrideType: FTF
    ]);
    const disc = createHash('sha256').update('account:ChainConfigOverride').digest().subarray(0, 8);
    const decoded = decodeChainConfigOverrideAccount(Buffer.concat([disc, body]));
    expect(decoded.overrideType).toBe('FTF');
    expect(decoded.remoteChainSelector).toBe(REMOTE_SELECTOR);
    expect(decoded.mint).toBe(MINT.toBase58());
    expect(decoded.inboundRateLimit).toEqual({
      tokens: 1000n,
      lastUpdated: 1700000000n,
      config: { enabled: true, capacity: 10000n, rate: 5n },
    });
    expect(decoded.outboundRateLimit.config.enabled).toBe(false);
  });

  it('rejects data with an unknown discriminator', () => {
    const garbage = Buffer.alloc(64, 0xab);
    expect(() => decodeChainConfigV2Account(garbage)).toThrow();
    expect(() => decodeChainConfigOverrideAccount(garbage)).toThrow();
  });
});

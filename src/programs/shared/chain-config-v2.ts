import { PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import { ASSOCIATED_TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { AccountBuilder } from '../../utils/accounts.js';
import { AnchorUtils } from '../../utils/anchor.js';
import { logger } from '../../utils/logger.js';

/**
 * Manual Borsh encoders and account builders for the CCIP 2.0 token-pool instructions.
 *
 * These are the local fallback for the SDK-first commands (`src/sdk/fallback.ts`): when the SDK
 * cannot resolve the pool state on-chain (encode mode before a deployment is visible to the RPC),
 * the same instruction is rebuilt here, byte for byte, and the simulation gate stays the
 * authority on uploadability. Layouts mirror the on-chain structs in
 * `chainlink-ccip-solana/contracts/programs/base-token-pool/src/{state,v2}.rs` and
 * `burnmint-token-pool/src/lib.rs`, and are pinned by the parity tests in
 * `test/sdk-parity.test.ts`.
 *
 * Encoding invariants (see docs/concepts/encoding.md): u64/u32/u16 little-endian, PublicKey 32
 * bytes, `Vec<T>` u32-LE length prefix + elements, Anchor discriminator
 * `sha256("global:<snake_name>")[0..8]`, enum variant = u8 ordinal.
 */

/** `FinalityConfig` on-chain: flags u16 (bit 0 = allow `safe` head) + block_depth u16. */
export interface FinalityConfigInput {
  flags: number;
  blockDepth: number;
}

/**
 * `TokenTransferFeeConfig` on-chain. `CrossChainGas` and `UsdCents` are single-field u32
 * newtypes, so they encode as bare u32-LE. Fees in USD cents (multiples of 0.01 USD); BPS fees
 * are deducted from the transferred asset, not added on top.
 */
export interface TokenTransferFeeConfigInput {
  destGasOverhead: number;
  destBytesOverhead: number;
  finalityFee: number;
  fastFinalityFee: number;
  finalityBpsFee: number;
  fastFinalityBpsFee: number;
  isEnabled: boolean;
}

/** `CCVConfig` on-chain: threshold amount plus the four per-direction verifier lists. */
export interface CCVConfigInput {
  thresholdAmount: bigint;
  outboundCcvs: PublicKey[];
  thresholdOutboundCcvs: PublicKey[];
  inboundCcvs: PublicKey[];
  thresholdInboundCcvs: PublicKey[];
}

/** `SetChainConfigV2Params` — the single argument of init/edit_chain_config_v2. */
export interface SetChainConfigV2ParamsInput {
  mint: PublicKey;
  remoteChainSelector: bigint;
  allowedFinalityConfig: FinalityConfigInput;
  tokenTransferFeeConfig: TokenTransferFeeConfigInput;
  ccvConfig: CCVConfigInput;
}

/** `RateLimitConfig` on-chain: enabled bool + capacity/rate u64s. */
export interface RateLimitConfigInput {
  enabled: boolean;
  capacity: bigint;
  rate: bigint;
}

/** The FTF variant of `PoolChainConfigOverrideType` — the only variant in CCIP 2.0. */
const OVERRIDE_TYPE_FTF = 0;

/** PDA seeds for the 2.0 accounts (see docs/concepts/pda-derivation.md). */
const SEEDS = {
  STATE: 'ccip_tokenpool_config',
  CHAIN_CONFIG_V2: 'ccip_tokenpool_chainconfig_2_0',
  CHAIN_CONFIG_OVERRIDE: 'chainconfig_override',
  FEE_VAULT: 'fee_vault',
  EVENT_AUTHORITY: '__event_authority',
} as const;

function u64Le(value: bigint): Buffer {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(value);
  return buf;
}

function u32Le(value: number): Buffer {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(value);
  return buf;
}

function u16Le(value: number): Buffer {
  const buf = Buffer.alloc(2);
  buf.writeUInt16LE(value);
  return buf;
}

function boolByte(value: boolean): Buffer {
  return Buffer.from([value ? 1 : 0]);
}

function vec(items: Buffer[]): Buffer {
  return Buffer.concat([u32Le(items.length), ...items]);
}

function encodeFinalityConfig(config: FinalityConfigInput): Buffer {
  return Buffer.concat([u16Le(config.flags), u16Le(config.blockDepth)]);
}

function encodeTokenTransferFeeConfig(config: TokenTransferFeeConfigInput): Buffer {
  return Buffer.concat([
    u32Le(config.destGasOverhead), // CrossChainGas newtype
    u32Le(config.destBytesOverhead),
    u32Le(config.finalityFee), // UsdCents newtype
    u32Le(config.fastFinalityFee), // UsdCents newtype
    u16Le(config.finalityBpsFee),
    u16Le(config.fastFinalityBpsFee),
    boolByte(config.isEnabled),
  ]);
}

function encodeCCVConfig(config: CCVConfigInput): Buffer {
  const pk = (key: PublicKey) => key.toBuffer();
  return Buffer.concat([
    u64Le(config.thresholdAmount),
    vec(config.outboundCcvs.map(pk)),
    vec(config.thresholdOutboundCcvs.map(pk)),
    vec(config.inboundCcvs.map(pk)),
    vec(config.thresholdInboundCcvs.map(pk)),
  ]);
}

function encodeSetChainConfigV2Params(params: SetChainConfigV2ParamsInput): Buffer {
  return Buffer.concat([
    params.mint.toBuffer(),
    u64Le(params.remoteChainSelector),
    encodeFinalityConfig(params.allowedFinalityConfig),
    encodeTokenTransferFeeConfig(params.tokenTransferFeeConfig),
    encodeCCVConfig(params.ccvConfig),
  ]);
}

/** Params for init/set/delete_chain_config_override (the FTF rate-limit override PDA). */
export interface ChainConfigOverrideParamsInput {
  remoteChainSelector: bigint;
  mint: PublicKey;
  inbound: RateLimitConfigInput;
  outbound: RateLimitConfigInput;
}

function encodeRateLimitConfig(config: RateLimitConfigInput): Buffer {
  return Buffer.concat([boolByte(config.enabled), u64Le(config.capacity), u64Le(config.rate)]);
}

function encodeOverrideParams(params: ChainConfigOverrideParamsInput): Buffer {
  return Buffer.concat([
    u64Le(params.remoteChainSelector),
    params.mint.toBuffer(),
    Buffer.from([OVERRIDE_TYPE_FTF]),
    encodeRateLimitConfig(params.inbound),
    encodeRateLimitConfig(params.outbound),
  ]);
}

function encodeOverrideRef(remoteChainSelector: bigint, mint: PublicKey): Buffer {
  return Buffer.concat([
    u64Le(remoteChainSelector),
    mint.toBuffer(),
    Buffer.from([OVERRIDE_TYPE_FTF]),
  ]);
}

/** PDA derivations for the 2.0 accounts. */
export function deriveChainConfigV2Pda(
  programId: PublicKey,
  mint: PublicKey,
  remoteChainSelector: bigint
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(SEEDS.CHAIN_CONFIG_V2), u64Le(remoteChainSelector), mint.toBuffer()],
    programId
  );
}

export function deriveChainConfigOverridePda(
  programId: PublicKey,
  mint: PublicKey,
  remoteChainSelector: bigint
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from(SEEDS.CHAIN_CONFIG_OVERRIDE),
      u64Le(remoteChainSelector),
      mint.toBuffer(),
      Buffer.from('ftf'),
    ],
    programId
  );
}

export function deriveFeeVaultPda(programId: PublicKey, mint: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(SEEDS.FEE_VAULT), mint.toBuffer()],
    programId
  );
}

export function deriveEventAuthorityPda(programId: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([Buffer.from(SEEDS.EVENT_AUTHORITY)], programId);
}

function statePda(programId: PublicKey, mint: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(SEEDS.STATE), mint.toBuffer()],
    programId
  )[0];
}

/**
 * Build `init_chain_config_v2` locally: creates the lane's `ChainConfigV2` (finality, fees, CCVs)
 * and the fee vault ATA for the pool's own mint, where the in-token BPS fee accrues.
 */
export async function buildInitChainConfigV2(
  programId: PublicKey,
  authority: PublicKey,
  params: SetChainConfigV2ParamsInput,
  tokenProgram: PublicKey
): Promise<TransactionInstruction> {
  logger.debug(
    {
      programId: programId.toString(),
      mint: params.mint.toString(),
      remoteChainSelector: params.remoteChainSelector.toString(),
    },
    'Building init_chain_config_v2 instruction locally'
  );

  const [chainConfigV2] = deriveChainConfigV2Pda(
    programId,
    params.mint,
    params.remoteChainSelector
  );
  const [feeVault] = deriveFeeVaultPda(programId, params.mint);
  const feeVaultTokenAccount = getAssociatedTokenAddressSync(
    params.mint,
    feeVault,
    true,
    tokenProgram
  );

  const accounts = new AccountBuilder()
    .addReadOnly(statePda(programId, params.mint))
    .addWritable(chainConfigV2)
    .addSigner(authority, true)
    .addReadOnly(SystemProgram.programId)
    .addReadOnly(params.mint)
    .addReadOnly(feeVault)
    .addWritable(feeVaultTokenAccount)
    .addReadOnly(tokenProgram)
    .addReadOnly(ASSOCIATED_TOKEN_PROGRAM_ID)
    .addReadOnly(deriveEventAuthorityPda(programId)[0])
    .addReadOnly(programId)
    .build();

  return AnchorUtils.buildInstruction(
    'init_chain_config_v2',
    programId,
    accounts,
    encodeSetChainConfigV2Params(params)
  );
}

/**
 * Build `edit_chain_config_v2` locally: replaces the lane's whole `ChainConfigV2`, reallocating
 * the PDA to fit the new CCV lists.
 */
export async function buildEditChainConfigV2(
  programId: PublicKey,
  authority: PublicKey,
  params: SetChainConfigV2ParamsInput
): Promise<TransactionInstruction> {
  logger.debug(
    {
      programId: programId.toString(),
      mint: params.mint.toString(),
      remoteChainSelector: params.remoteChainSelector.toString(),
    },
    'Building edit_chain_config_v2 instruction locally'
  );

  const [chainConfigV2] = deriveChainConfigV2Pda(
    programId,
    params.mint,
    params.remoteChainSelector
  );

  const accounts = new AccountBuilder()
    .addReadOnly(statePda(programId, params.mint))
    .addWritable(chainConfigV2)
    .addSigner(authority, true)
    .addReadOnly(SystemProgram.programId)
    .addReadOnly(deriveEventAuthorityPda(programId)[0])
    .addReadOnly(programId)
    .build();

  return AnchorUtils.buildInstruction(
    'edit_chain_config_v2',
    programId,
    accounts,
    encodeSetChainConfigV2Params(params)
  );
}

/**
 * Build `init_chain_config_override` locally: creates the lane's FTF rate-limit override PDA.
 */
export async function buildInitChainConfigOverride(
  programId: PublicKey,
  authority: PublicKey,
  params: ChainConfigOverrideParamsInput
): Promise<TransactionInstruction> {
  logger.debug(
    {
      programId: programId.toString(),
      mint: params.mint.toString(),
      remoteChainSelector: params.remoteChainSelector.toString(),
    },
    'Building init_chain_config_override instruction locally'
  );

  const [override] = deriveChainConfigOverridePda(
    programId,
    params.mint,
    params.remoteChainSelector
  );

  const accounts = new AccountBuilder()
    .addReadOnly(statePda(programId, params.mint))
    .addWritable(override)
    .addSigner(authority, true)
    .addReadOnly(SystemProgram.programId)
    .addReadOnly(deriveEventAuthorityPda(programId)[0])
    .addReadOnly(programId)
    .build();

  return AnchorUtils.buildInstruction(
    'init_chain_config_override',
    programId,
    accounts,
    encodeOverrideParams(params)
  );
}

/**
 * Build `set_chain_config_override_rate_limit` locally: updates the FTF override's rate limits.
 * Callable by the pool owner or the rate-limit admin.
 */
export async function buildSetChainConfigOverrideRateLimit(
  programId: PublicKey,
  authority: PublicKey,
  params: ChainConfigOverrideParamsInput
): Promise<TransactionInstruction> {
  logger.debug(
    {
      programId: programId.toString(),
      mint: params.mint.toString(),
      remoteChainSelector: params.remoteChainSelector.toString(),
    },
    'Building set_chain_config_override_rate_limit instruction locally'
  );

  const [override] = deriveChainConfigOverridePda(
    programId,
    params.mint,
    params.remoteChainSelector
  );

  const accounts = new AccountBuilder()
    .addReadOnly(statePda(programId, params.mint))
    .addWritable(override)
    .addSigner(authority)
    .addReadOnly(deriveEventAuthorityPda(programId)[0])
    .addReadOnly(programId)
    .build();

  return AnchorUtils.buildInstruction(
    'set_chain_config_override_rate_limit',
    programId,
    accounts,
    encodeOverrideParams(params)
  );
}

/**
 * Build `delete_chain_config_override` locally: closes the FTF override PDA, refunding rent to
 * the authority.
 */
export async function buildDeleteChainConfigOverride(
  programId: PublicKey,
  authority: PublicKey,
  remoteChainSelector: bigint,
  mint: PublicKey
): Promise<TransactionInstruction> {
  logger.debug(
    {
      programId: programId.toString(),
      mint: mint.toString(),
      remoteChainSelector: remoteChainSelector.toString(),
    },
    'Building delete_chain_config_override instruction locally'
  );

  const [override] = deriveChainConfigOverridePda(programId, mint, remoteChainSelector);

  const accounts = new AccountBuilder()
    .addReadOnly(statePda(programId, mint))
    .addWritable(override)
    .addSigner(authority, true)
    .addReadOnly(deriveEventAuthorityPda(programId)[0])
    .addReadOnly(programId)
    .build();

  return AnchorUtils.buildInstruction(
    'delete_chain_config_override',
    programId,
    accounts,
    encodeOverrideRef(remoteChainSelector, mint)
  );
}

/**
 * Build `withdraw_fee_tokens` locally: withdraws accrued fees in one fee token from the pool's
 * fee vault to the recipient's ATA. `amount` null withdraws the whole balance.
 */
export async function buildWithdrawFeeTokens(
  programId: PublicKey,
  authority: PublicKey,
  mint: PublicKey,
  feeTokenMint: PublicKey,
  recipient: PublicKey,
  amount: bigint | null,
  feeTokenProgram: PublicKey
): Promise<TransactionInstruction> {
  logger.debug(
    {
      programId: programId.toString(),
      mint: mint.toString(),
      feeTokenMint: feeTokenMint.toString(),
      recipient: recipient.toString(),
    },
    'Building withdraw_fee_tokens instruction locally'
  );

  const [feeVault] = deriveFeeVaultPda(programId, mint);
  const feeVaultTokenAccount = getAssociatedTokenAddressSync(
    feeTokenMint,
    feeVault,
    true,
    feeTokenProgram
  );
  const recipientTokenAccount = getAssociatedTokenAddressSync(
    feeTokenMint,
    recipient,
    true,
    feeTokenProgram
  );

  const accounts = new AccountBuilder()
    .addReadOnly(statePda(programId, mint))
    .addReadOnly(mint)
    .addReadOnly(feeVault)
    .addWritable(feeVaultTokenAccount)
    .addWritable(recipientTokenAccount)
    .addReadOnly(feeTokenMint)
    .addReadOnly(feeTokenProgram)
    .addSigner(authority)
    .build();

  // amount: Option<u64> — 0 for null, 1 + u64 for Some
  const amountBuf =
    amount === null ? Buffer.from([0]) : Buffer.concat([Buffer.from([1]), u64Le(amount)]);

  return AnchorUtils.buildInstruction('withdraw_fee_tokens', programId, accounts, amountBuf);
}

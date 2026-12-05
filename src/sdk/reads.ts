// The chain-config decoders live in the SDK's compiled solana module, reachable through the
// package's declared `./dist/*` subpath. The root entrypoint only re-exports the high-level
// reads, which drop `remote.decimals` and the rate-limit `lastUpdated`/`enabled` fields this
// CLI displays, and skip remote chains they cannot name.
import {
  decodeTokenPoolChainConfig,
  decodeTokenPoolChainConfigV2,
  decodeTokenPoolChainConfigOverride,
} from '@chainlink/ccip-sdk/dist/solana/token-pool.js';

/** BN as decoded by Anchor's borsh coder, narrowed to what the mapping below needs. */
type BnLike = { toString(radix?: number): string };

/** Remote address as displayed by the CLI: 0x-prefixed hex plus its byte length. */
export interface RemoteAddress {
  address: string; // Hex-encoded
  length: number; // Byte length
}

/** Rate limit token bucket structure */
export interface RateLimitTokenBucket {
  tokens: bigint;
  lastUpdated: bigint;
  config: {
    enabled: boolean;
    capacity: bigint;
    rate: bigint;
  };
}

/** Chain config account structure */
export interface ChainConfigAccount {
  base: {
    remote: {
      poolAddresses: RemoteAddress[];
      tokenAddress: RemoteAddress;
      decimals: number;
    };
    inboundRateLimit: RateLimitTokenBucket;
    outboundRateLimit: RateLimitTokenBucket;
  };
}

/**
 * Decode a token pool `ChainConfig` account with the SDK's IDL coder, mapped onto the CLI's
 * display shape.
 *
 * The SDK's high-level read (`getTokenPoolRemotes`) drops `remote.decimals` and the rate-limit
 * `lastUpdated`/`enabled` fields; this decoder — the same one that read uses internally —
 * returns the full on-chain shape. Without a `poolType` it tries both known layouts (the
 * canonical one, then the versioned CCTP/Lombard one), so it decodes strictly more accounts
 * than the CLI's manual deserializer.
 *
 * @param data - Raw account data buffer from the blockchain
 * @returns The chain config in the CLI's display shape
 * @throws When the data carries neither known account discriminator or fails to decode
 */
/** Map an SDK-decoded rate-limit bucket (BN fields) onto the CLI's display shape. */
const toRateLimit = (bucket: {
  tokens: BnLike;
  lastUpdated: BnLike;
  cfg: { enabled: boolean; capacity: BnLike; rate: BnLike };
}): RateLimitTokenBucket => ({
  tokens: BigInt(bucket.tokens.toString()),
  lastUpdated: BigInt(bucket.lastUpdated.toString()),
  config: {
    enabled: bucket.cfg.enabled,
    capacity: BigInt(bucket.cfg.capacity.toString()),
    rate: BigInt(bucket.cfg.rate.toString()),
  },
});

export function decodeChainConfigAccount(data: Buffer): ChainConfigAccount {
  const decoded = decodeTokenPoolChainConfig(data);

  const toRemoteAddress = (remote: { address: Buffer }): RemoteAddress => ({
    address: `0x${remote.address.toString('hex')}`,
    length: remote.address.length,
  });

  return {
    base: {
      remote: {
        poolAddresses: decoded.remote.poolAddresses.map(toRemoteAddress),
        tokenAddress: toRemoteAddress(decoded.remote.tokenAddress),
        decimals: decoded.remote.decimals,
      },
      inboundRateLimit: toRateLimit(decoded.inboundRateLimit),
      outboundRateLimit: toRateLimit(decoded.outboundRateLimit),
    },
  };
}

/** CCV lists a 2.0 pool requires on a lane, in the CLI's display shape. */
export interface CCVConfigAccount {
  thresholdAmount: bigint;
  outboundCcvs: string[];
  thresholdOutboundCcvs: string[];
  inboundCcvs: string[];
  thresholdInboundCcvs: string[];
}

/** A 2.0 lane's `ChainConfigV2` in the CLI's display shape. */
export interface ChainConfigV2Account {
  version: number;
  remoteChainSelector: bigint;
  mint: string;
  /** Allowed finality policy for outbound transfers: flags bit 0 = allow the `safe` head. */
  allowedFinalityConfig: { flags: number; blockDepth: number };
  tokenTransferFeeConfig: {
    destGasOverhead: number;
    destBytesOverhead: number;
    /** Multiples of 0.01 USD. */
    finalityFee: number;
    fastFinalityFee: number;
    /** Basis points, deducted from the transferred asset. */
    finalityBpsFee: number;
    fastFinalityBpsFee: number;
    isEnabled: boolean;
  };
  ccvConfig: CCVConfigAccount;
}

/**
 * Decode a 2.0 token pool `ChainConfigV2` account with the SDK's IDL coder, mapped onto the
 * CLI's display shape.
 *
 * The SDK's exported `TokenPoolChainConfigV2` type is narrowed to the fields init/edit write;
 * the coder actually returns the full on-chain account (bump, version, selector, mint), which
 * this mapping consumes.
 *
 * @param data - Raw account data buffer from the blockchain
 * @returns The lane's 2.0 config (finality policy, transfer fees, CCV lists)
 * @throws When the data is not a `ChainConfigV2` account
 */
export function decodeChainConfigV2Account(data: Buffer): ChainConfigV2Account {
  const decoded = decodeTokenPoolChainConfigV2(data) as ReturnType<
    typeof decodeTokenPoolChainConfigV2
  > & {
    version: number;
    remoteChainSelector: BnLike;
    mint: { toBase58(): string };
  };

  return {
    version: decoded.version,
    remoteChainSelector: BigInt(decoded.remoteChainSelector.toString()),
    mint: decoded.mint.toBase58(),
    allowedFinalityConfig: {
      flags: decoded.allowedFinalityConfig.flags,
      blockDepth: decoded.allowedFinalityConfig.blockDepth,
    },
    tokenTransferFeeConfig: {
      destGasOverhead: decoded.tokenTransferFeeConfig.destGasOverhead,
      destBytesOverhead: decoded.tokenTransferFeeConfig.destBytesOverhead,
      finalityFee: decoded.tokenTransferFeeConfig.finalityFee,
      fastFinalityFee: decoded.tokenTransferFeeConfig.fastFinalityFee,
      finalityBpsFee: decoded.tokenTransferFeeConfig.finalityBpsFee,
      fastFinalityBpsFee: decoded.tokenTransferFeeConfig.fastFinalityBpsFee,
      isEnabled: decoded.tokenTransferFeeConfig.isEnabled,
    },
    ccvConfig: {
      thresholdAmount: BigInt(decoded.ccvConfig.thresholdAmount.toString()),
      outboundCcvs: decoded.ccvConfig.outboundCcvs.map((ccv: { toBase58(): string }) =>
        ccv.toBase58()
      ),
      thresholdOutboundCcvs: decoded.ccvConfig.thresholdOutboundCcvs.map(
        (ccv: { toBase58(): string }) => ccv.toBase58()
      ),
      inboundCcvs: decoded.ccvConfig.inboundCcvs.map((ccv: { toBase58(): string }) =>
        ccv.toBase58()
      ),
      thresholdInboundCcvs: decoded.ccvConfig.thresholdInboundCcvs.map(
        (ccv: { toBase58(): string }) => ccv.toBase58()
      ),
    },
  };
}

/** A lane's FTF `ChainConfigOverride` (rate-limit buckets) in the CLI's display shape. */
export interface ChainConfigOverrideAccount {
  version: number;
  remoteChainSelector: bigint;
  mint: string;
  /** Which flavour of transfer this override applies to; `FTF` is the only variant in 2.0. */
  overrideType: 'FTF';
  inboundRateLimit: RateLimitTokenBucket;
  outboundRateLimit: RateLimitTokenBucket;
}

/**
 * Decode a token pool FTF `ChainConfigOverride` account with the SDK's IDL coder, mapped onto
 * the CLI's display shape.
 *
 * @param data - Raw account data buffer from the blockchain
 * @returns The override's rate-limit buckets
 * @throws When the data is not a `ChainConfigOverride` account
 */
export function decodeChainConfigOverrideAccount(data: Buffer): ChainConfigOverrideAccount {
  // The SDK's decoded shape is the unwrapped `BaseOverrideConfig` (no bump/version fields).
  const decoded = decodeTokenPoolChainConfigOverride(data) as ReturnType<
    typeof decodeTokenPoolChainConfigOverride
  > & {
    remoteChainSelector: BnLike;
    mint: { toBase58(): string };
    inboundRateLimit: Parameters<typeof toRateLimit>[0];
    outboundRateLimit: Parameters<typeof toRateLimit>[0];
  };

  return {
    version: 1,
    remoteChainSelector: BigInt(decoded.remoteChainSelector.toString()),
    mint: decoded.mint.toBase58(),
    overrideType: 'FTF',
    inboundRateLimit: toRateLimit(decoded.inboundRateLimit),
    outboundRateLimit: toRateLimit(decoded.outboundRateLimit),
  };
}

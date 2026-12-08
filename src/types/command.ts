import type { Keypair } from '@solana/web3.js';
import type { TransactionOutputFormat } from '../utils/constants.js';

/**
 * Global CLI options available on the root Commander program
 */
export interface GlobalCommandOptions {
  verbose?: boolean;
  environment?: string;
  rpcUrl?: string;
  resolvedRpcUrl?: string;
  execute?: boolean;
  keypair?: string;
  format?: TransactionOutputFormat;
  /** Emit one JSON object on stdout and push every other write to stderr */
  json?: boolean;
  /** Cached signer keypair, loaded once per invocation in --execute mode */
  _signerKeypair?: Keypair;
}

/**
 * Standard Commander.js command context type used across all commands
 */
export interface CommandContext {
  parent?: {
    parent?: { opts(): GlobalCommandOptions } | null;
    opts(): GlobalCommandOptions;
  } | null;
}

/**
 * Standard options for initialize pool commands
 */
export interface InitializePoolOptions {
  programId: string;
  mint: string;
  authority: string;
}

/** Options for create-token-account (same shape as initialize-pool). */
export type CreateTokenAccountOptions = InitializePoolOptions;

/** Options for the read-only inspect-token auditor. */
export interface InspectTokenOptions {
  programId: string; // router program
  mint: string;
  poolProgramId: string;
  feeQuoterProgramId?: string;
}

/**
 * Standard options for accept ownership commands
 */
export interface AcceptOwnershipOptions {
  programId: string;
  mint: string;
  authority: string;
}

/**
 * Standard options for transfer ownership commands
 */
export interface TransferOwnershipOptions {
  programId: string;
  mint: string;
  authority: string;
  proposedOwner: string;
}

/**
 * Standard options for set rate limit admin commands
 */
export interface SetRateLimitAdminOptions {
  programId: string;
  mint: string;
  authority: string;
  newRateLimitAdmin: string;
}

/**
 * Standard options for get state commands
 */
export interface GetStateOptions {
  programId: string;
  mint: string;
}

/**
 * Standard options for get chain config commands
 */
export interface GetChainConfigOptions {
  programId: string;
  mint: string;
  remoteChainSelector: string;
}

/**
 * Standard options for configure allow list commands
 */
export interface ConfigureAllowListOptions {
  programId: string;
  mint: string;
  authority: string;
  add: string;
  enabled: string;
}

/**
 * Standard options for remove from allow list commands
 */
export interface RemoveFromAllowListOptions {
  programId: string;
  mint: string;
  authority: string;
  remove: string;
}

/**
 * Standard options for init chain remote config commands
 */
export interface InitChainRemoteConfigOptions {
  programId: string;
  mint: string;
  authority: string;
  remoteChainSelector: string;
  poolAddresses: string;
  tokenAddress: string;
  decimals: string;
}

/**
 * Standard options for edit chain remote config commands
 */
export interface EditChainRemoteConfigOptions {
  programId: string;
  mint: string;
  authority: string;
  remoteChainSelector: string;
  poolAddresses: string;
  tokenAddress: string;
  decimals: string;
}

/**
 * Standard options for delete chain config commands
 */
export interface DeleteChainConfigOptions {
  programId: string;
  mint: string;
  authority: string;
  remoteChainSelector: string;
}

/**
 * Standard options for set chain rate limit commands
 */
export interface SetChainRateLimitOptions {
  programId: string;
  mint: string;
  authority: string;
  remoteChainSelector: string;
  inboundEnabled: string;
  inboundCapacity: string;
  inboundRate: string;
  outboundEnabled: string;
  outboundCapacity: string;
  outboundRate: string;
}

/**
 * Standard options for provide liquidity commands
 */
export interface ProvideLiquidityOptions {
  programId: string;
  mint: string;
  authority: string;
  amount: string;
  /** Prepend the SPL Approve in the same transaction instead of relying on an earlier one. */
  autoApprove?: boolean;
}

/**
 * Standard options for withdraw liquidity commands
 */
export interface WithdrawLiquidityOptions {
  programId: string;
  mint: string;
  authority: string;
  amount: string;
}

/**
 * Standard options for set rebalancer commands
 */
export interface SetRebalancerOptions {
  programId: string;
  mint: string;
  authority: string;
  rebalancer: string;
}

/**
 * Standard options for set can accept liquidity commands
 */
export interface SetCanAcceptLiquidityOptions {
  programId: string;
  mint: string;
  authority: string;
  allow: string;
}

// ── CCIP 2.0 token pool options ──────────────────────────────────────────────

/**
 * Options for init/edit-chain-config-v2 commands. Each section (finality, fees, CCVs) is
 * opt-in: its flags must be present for it to be written; omitted sections keep their current
 * on-chain value on edit and default on init.
 */
export interface ChainConfigV2Options {
  programId: string;
  mint: string;
  authority: string;
  remoteChainSelector: string;
  blockDepth?: string;
  allowSafe?: string;
  feeEnabled?: string;
  destGasOverhead?: string;
  destBytesOverhead?: string;
  finalityFeeUsdCents?: string;
  fastFinalityFeeUsdCents?: string;
  finalityBpsFee?: string;
  fastFinalityBpsFee?: string;
  outboundCcvs?: string;
  thresholdOutboundCcvs?: string;
  inboundCcvs?: string;
  thresholdInboundCcvs?: string;
  ccvThresholdAmount?: string;
}

/** Options for the get-chain-config-v2 read command. */
export interface GetChainConfigV2Options {
  programId: string;
  mint: string;
  remoteChainSelector: string;
}

/** Options for init/set-fast-finality-rate-limit commands (the FTF override buckets). */
export interface FastFinalityRateLimitOptions {
  programId: string;
  mint: string;
  authority: string;
  remoteChainSelector: string;
  inboundEnabled: string;
  inboundCapacity: string;
  inboundRate: string;
  outboundEnabled: string;
  outboundCapacity: string;
  outboundRate: string;
}

/** Options for delete-fast-finality-rate-limit commands. */
export interface DeleteFastFinalityRateLimitOptions {
  programId: string;
  mint: string;
  authority: string;
  remoteChainSelector: string;
}

/** Options for withdraw-fee-tokens commands. */
export interface WithdrawFeeTokensOptions {
  programId: string;
  mint: string;
  authority: string;
  feeTokenMint: string;
  recipient: string;
  amount?: string;
}

// ── Router 2.0 options ───────────────────────────────────────────────────────

/** Options for the router set-pool-interface-implementation command. */
export interface SetPoolInterfaceImplementationOptions {
  programId: string;
  mint: string;
  authority: string;
  interfaceVersion: string;
  accountResolution?: string;
}

/** Options for the router upgrade-token-admin-registry command. */
export interface UpgradeTokenAdminRegistryOptions {
  programId: string;
  mint: string;
  authority: string;
}

/** Options for the router get-token-admin-registry read command. */
export interface GetTokenAdminRegistryOptions {
  programId: string;
  mint: string;
}

/**
 * Standard options for SPL Token approve commands
 */
export interface ApproveOptions {
  mint: string;
  tokenAccount?: string;
  delegate: string;
  authority: string;
  amount: string;
}

/**
 * Standard options for append remote pool addresses commands
 */
export interface AppendRemotePoolAddressesOptions {
  programId: string;
  mint: string;
  authority: string;
  remoteChainSelector: string;
  addresses: string;
}

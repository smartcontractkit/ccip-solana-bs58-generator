import { Connection, PublicKey } from '@solana/web3.js';
import { SolanaTokenManager } from '@chainlink/ccip-sdk/cct/solana';
import { logger } from '../utils/logger.js';

/**
 * Registers every chain family in the SDK's `supportedChains` registry, lazily.
 *
 * The remote-config operations (`init/edit-chain-remote-config`, `append-remote-pool-addresses`)
 * parse remote token/pool addresses against the remote chain's family (`parseRemoteAddress`),
 * which requires that family to be registered; importing only `./cct/solana` leaves EVM and
 * others unregistered. The `/all` barrel is the SDK's sanctioned way to register them all.
 *
 * It must stay a dynamic import: the barrel statically reaches `dist/evm/index.js`, which ships
 * an explicit-resource-management `using` declaration that Node 22 cannot parse. Importing it
 * statically would crash the CLI at startup on Node 22 (the repo's `engines` floor). Deferring
 * it to first use keeps every command that does not touch remote addresses working everywhere,
 * and `registerChainFamilies` lets the remote-config commands fall back to the local builder
 * (parity-tested byte-identical) when the barrel cannot load.
 */
let chainFamiliesRegistered: Promise<boolean> | undefined;

/** @returns true when every family is registered, false when the `/all` barrel cannot load. */
export function registerChainFamilies(): Promise<boolean> {
  chainFamiliesRegistered ??= import('@chainlink/ccip-sdk/all')
    .then(() => true)
    .catch((error: unknown) => {
      chainFamiliesRegistered = undefined; // a later call may run on a newer runtime
      logger.warn(
        {
          reason: error instanceof Error ? error.message : String(error),
        },
        'SDK chain family registration unavailable, remote-address commands will use the local builder'
      );
      return false;
    });
  return chainFamiliesRegistered;
}

/**
 * Thin adapter over the SDK's {@link SolanaTokenManager}.
 *
 * The CLI keeps its own transaction pipeline (legacy-message compile, simulation gate, Squads
 * semantics, --json envelopes); the SDK replaces only the hand-rolled instruction builders.
 * Every swapped command maps its flags to a `generateUnsigned*` call and feeds the returned
 * `instructions` into the unchanged `finalizeTransaction`.
 *
 * One manager per RPC URL; `SolanaChain.fromUrl` resolves the network from the genesis hash
 * (devnet/testnet/mainnet) and memoizes account reads, so reuse across commands in one process.
 */
/**
 * The SDK's console-shaped logger, routed through the CLI's pino instance.
 *
 * The SDK defaults every internal logger to `console`, whose `debug` writes to stdout —
 * polluting the `--json` document. Pino writes to stderr and honours the CLI's level, so SDK
 * diagnostics stay visible with `--verbose` and invisible otherwise.
 */
const sdkLogger = {
  debug: (...args: unknown[]) => void logger.debug(args),
  info: (...args: unknown[]) => void logger.info(args),
  warn: (...args: unknown[]) => void logger.warn(args),
  error: (...args: unknown[]) => void logger.error(args),
};

export async function getManager(rpcUrl: string): Promise<SolanaTokenManager> {
  return SolanaTokenManager.fromUrl(rpcUrl, { logger: sdkLogger });
}

/**
 * Build a manager from an existing Connection, for tests that stub the RPC surface.
 * The genesis hash must map to a known Solana network (devnet/testnet/mainnet).
 */
export async function getManagerForConnection(connection: Connection): Promise<SolanaTokenManager> {
  return SolanaTokenManager.fromProvider(connection, { logger: sdkLogger });
}

/** Common flag-to-param mapping for pool-program commands. */
export interface PoolCommandParams {
  /** The pool program ID from --program-id. */
  poolProgramAddress: PublicKey;
  /** The authority from --authority: Squads vault in encode mode, keypair pubkey with --execute. */
  authority: PublicKey;
}

/** Map CLI authority semantics onto SDK generate params. */
export function toGenerateParams(params: PoolCommandParams): {
  payer: string;
  authority: string;
  poolProgramAddress: string;
} {
  return {
    payer: params.authority.toBase58(),
    authority: params.authority.toBase58(),
    poolProgramAddress: params.poolProgramAddress.toBase58(),
  };
}

/**
 * Re-add the `0x` prefix the zod schemas strip from remote token/pool addresses.
 *
 * The CLI's schemas accept `(0x)?hex` and normalize to bare hex; the SDK's remote-address parser
 * (`parseRemoteAddress` → `decodeAddress`) requires `0x`-prefixed hex for SVM-family remotes and
 * for short EVM hex, though it tolerates bare hex of ≥40 chars. Prefixing unconditionally keeps
 * every spelling the CLI ever accepted working through the SDK path, and the SDK still validates
 * the result against the remote chain's family.
 */
export function toRemoteSdkAddress(address: string): string {
  return address.startsWith('0x') || address.startsWith('0X') ? address : `0x${address}`;
}

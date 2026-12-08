import { TransactionInstruction } from '@solana/web3.js';
import { SolanaTokenManager } from '@chainlink/ccip-sdk/cct/solana';
import { logger } from '../utils/logger.js';

/**
 * Build instructions through the SDK's `generateUnsigned*` operations, falling back to the local
 * manual builder when the SDK refuses because the pool state account is not found on-chain.
 *
 * Why the fallback exists: the SDK resolves the pool program by reading the pool state PDA and
 * throws `CCIPTokenPoolStateNotFoundError` when it is absent. The CLI's contract is broader —
 * encode-mode commands must produce a transaction even when the RPC cannot see the pool yet
 * (fresh devnet deployments, RPC lag, or deliberately offline encoding), because the simulation
 * gate is the authority on whether the transaction is uploadable. When the SDK cannot resolve,
 * we rebuild the same instruction locally and let the simulation gate decide.
 *
 * `sdkCall` receives the manager; `localFallback` rebuilds the instruction the pre-SDK way.
 * Any non-state-not-found SDK error (bad params, wrong pool type, RPC failure) propagates.
 */
export async function buildWithFallback(
  manager: SolanaTokenManager,
  sdkCall: (manager: SolanaTokenManager) => Promise<{ instructions: TransactionInstruction[] }>,
  localFallback: () => Promise<TransactionInstruction[]>
): Promise<TransactionInstruction[]> {
  try {
    return (await sdkCall(manager)).instructions;
  } catch (error) {
    if (isPoolStateNotFound(error) || isChainFamilyUnregistered(error)) {
      logger.warn(
        { reason: 'pool state not found on-chain; building locally, simulation gate will verify' },
        'SDK pool resolution unavailable, using local builder fallback'
      );
      return localFallback();
    }
    throw error;
  }
}

/**
 * Generic variant of {@link buildWithFallback} for results that carry extra fields besides
 * `instructions` — e.g. ALT creation's `lookupTableAddress`. The SDK call and the local
 * fallback must return the same shape.
 */
export async function buildResultWithFallback<T extends { instructions: TransactionInstruction[] }>(
  manager: SolanaTokenManager,
  sdkCall: (manager: SolanaTokenManager) => Promise<T>,
  localFallback: () => Promise<T>
): Promise<T> {
  try {
    return await sdkCall(manager);
  } catch (error) {
    if (isPoolStateNotFound(error) || isChainFamilyUnregistered(error)) {
      logger.warn(
        { reason: 'pool state not found on-chain; building locally, simulation gate will verify' },
        'SDK pool resolution unavailable, using local builder fallback'
      );
      return localFallback();
    }
    throw error;
  }
}

/** True when the SDK error means the pool state account could not be read — the fallback case. */
export function isPoolStateNotFound(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'CCIPTokenPoolStateNotFoundError' ||
      /no canonical burn-mint or lock-release token pool exists|TokenPool State PDA not found/i.test(
        error.message
      ))
  );
}

/**
 * True when the SDK error means the remote chain's family is not registered in `supportedChains`
 * — thrown by `parseRemoteAddress` when the `/all` barrel could not load (e.g. Node 22 cannot
 * parse the `using` declaration in `dist/evm/index.js`). The local builder encodes the same
 * remote addresses from the CLI's own hex validation, so the fallback is byte-identical.
 */
export function isChainFamilyUnregistered(error: unknown): boolean {
  return (
    error instanceof Error &&
    /chain family is not registered|CCIPChainFamilyUnsupportedError/i.test(error.message)
  );
}

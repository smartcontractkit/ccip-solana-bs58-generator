import type { Idl } from './index.js';
// `with`, not the withdrawn `assert`: Node >= 22 dropped `assert` and throws a SyntaxError while
// loading this file. `tsx` still accepts the old spelling, so `pnpm bs58` stays green and only the
// compiled dist/ breaks - which is what the installed `cct-solana-tx` binary runs.
import burnmintIdl from '../programs/burnmint-token-pool/idl.json' with { type: 'json' };
import burnmintIdlV2 from '../programs/burnmint-token-pool/idl-2.0.json' with { type: 'json' };
import lockreleaseIdl from '../programs/lockrelease-token-pool/idl.json' with { type: 'json' };
import lockreleaseIdlV2 from '../programs/lockrelease-token-pool/idl-2.0.json' with { type: 'json' };
import routerIdl from '../programs/router/idl.json' with { type: 'json' };
import routerIdlV2 from '../programs/router/idl-2.0.json' with { type: 'json' };

/**
 * Program configuration interface
 */
export interface ProgramConfig {
  name: string;
  displayName: string;
  description: string;
  hasIdl: boolean;
  idl?: Idl; // The actual IDL object
  /**
   * The CCIP 2.0 IDL (Anchor spec 0.1.0, snake_case names), stored in parallel with the 1.6-era
   * `idl`. The 2.0-only instructions (chain config v2, FTF overrides, fee withdrawal, pool
   * interface declaration) exist only here; the local fallback encoders read their layouts from
   * this file so the byte-level code stays provably in sync with the on-chain program.
   */
  idlV2?: Idl;
  supportedInstructions: string[];
}

/**
 * Registry of all supported programs
 */
export const PROGRAM_REGISTRY = {
  'burnmint-token-pool': {
    name: 'burnmint-token-pool',
    displayName: 'Burnmint Token Pool',
    description: 'CCIP Burnmint Token Pool Program',
    hasIdl: true,
    idl: burnmintIdl as unknown as Idl,
    idlV2: burnmintIdlV2 as unknown as Idl,
    supportedInstructions: [
      'initialize',
      'acceptOwnership',
      'transferOwnership',
      'setRateLimitAdmin',
      'getState',
      'getChainConfig',
      'setChainRateLimit',
      'initChainRemoteConfig',
      'editChainRemoteConfig',
      'appendRemotePoolAddresses',
      'deleteChainConfig',
      'configureAllowList',
      'removeFromAllowList',
      'initChainConfigV2',
      'editChainConfigV2',
      'observeChainConfigV2',
      'initChainConfigOverride',
      'setChainConfigOverrideRateLimit',
      'deleteChainConfigOverride',
      'withdrawFeeTokens',
    ],
  },
  'lockrelease-token-pool': {
    name: 'lockrelease-token-pool',
    displayName: 'Lockrelease Token Pool',
    description: 'CCIP Lockrelease Token Pool Program',
    hasIdl: true,
    idl: lockreleaseIdl as unknown as Idl,
    idlV2: lockreleaseIdlV2 as unknown as Idl,
    supportedInstructions: [
      'initialize',
      'acceptOwnership',
      'transferOwnership',
      'setRateLimitAdmin',
      'getState',
      'getChainConfig',
      'setChainRateLimit',
      'initChainRemoteConfig',
      'editChainRemoteConfig',
      'appendRemotePoolAddresses',
      'deleteChainConfig',
      'configureAllowList',
      'removeFromAllowList',
      'provideLiquidity',
      'withdrawLiquidity',
      'setCanAcceptLiquidity',
      'setRebalancer',
      'initChainConfigV2',
      'editChainConfigV2',
      'observeChainConfigV2',
      'initChainConfigOverride',
      'setChainConfigOverrideRateLimit',
      'deleteChainConfigOverride',
      'withdrawFeeTokens',
    ],
  },
  router: {
    name: 'router',
    displayName: 'CCIP Router',
    description: 'CCIP Router Program',
    hasIdl: true,
    idl: routerIdl as unknown as Idl,
    idlV2: routerIdlV2 as unknown as Idl,
    supportedInstructions: [
      'owner_propose_administrator',
      'owner_override_pending_administrator',
      'accept_admin_role_token_admin_registry',
      'transfer_admin_role_token_admin_registry',
      'set_pool',
      'set_pool_interface_implementation',
      'upgrade_token_admin_registry',
    ],
  },
} as const satisfies Record<string, ProgramConfig>;

// Extract the program names as a union type for better DX
export type ProgramName = keyof typeof PROGRAM_REGISTRY;

/**
 * Get program configuration by name
 */
export function getProgramConfig(programName: ProgramName): ProgramConfig {
  return PROGRAM_REGISTRY[programName];
}

/**
 * Get programs that have IDL support
 */
export function getIdlEnabledPrograms(): ProgramConfig[] {
  return Object.values(PROGRAM_REGISTRY).filter(config => config.hasIdl);
}

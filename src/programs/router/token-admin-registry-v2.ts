import { PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import { AccountBuilder } from '../../utils/accounts.js';
import { AnchorUtils } from '../../utils/anchor.js';
import { logger } from '../../utils/logger.js';

/**
 * Manual Borsh encoders and account builders for the CCIP 2.0 Router TokenAdminRegistry
 * instructions: `set_pool_interface_implementation` and `upgrade_token_admin_registry`.
 *
 * Local fallback for the SDK-first router commands (`src/sdk/fallback.ts`), mirroring
 * `chainlink-ccip-solana/contracts/programs/ccip-router/src/instructions/`. Pinned byte-for-byte
 * by the parity tests in `test/sdk-parity.test.ts`.
 *
 * `set_pool_interface_implementation` declares which pool interface a token's pool implements —
 * the explicit step that opts a pool into CCIP 2.0 lanes (`interfaceVersion: 2`). The Router
 * accepts exactly one account resolution per interface: `NoResolution` for 1,
 * `WithoutExtendedLookupTable` for 2.
 */

/** How the Router resolves a pool's accounts on transfers. Ordinals per the on-chain enum. */
export type AccountResolution = 'NoResolution' | 'Standard' | 'WithoutExtendedLookupTable';

const RESOLUTION_ORDINALS: Record<AccountResolution, number> = {
  NoResolution: 0,
  Standard: 1,
  WithoutExtendedLookupTable: 2,
};

/** The resolution the Router requires for each pool interface version. */
export function requiredResolution(interfaceVersion: 1 | 2): AccountResolution {
  return interfaceVersion === 2 ? 'WithoutExtendedLookupTable' : 'NoResolution';
}

function u8(value: number): Buffer {
  return Buffer.from([value]);
}

/** Router config PDA, seeds `["config"]`. */
export function deriveRouterConfigPda(router: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([Buffer.from('config')], router);
}

/** TokenAdminRegistry PDA, seeds `["token_admin_registry", mint]`. */
export function deriveTokenAdminRegistryPda(
  router: PublicKey,
  mint: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from('token_admin_registry'), mint.toBuffer()],
    router
  );
}

function eventAuthorityPda(router: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from('__event_authority')], router)[0];
}

/**
 * Build `set_pool_interface_implementation` locally: records in the token's TokenAdminRegistry
 * which pool interface its pool implements and how the Router resolves the pool's accounts.
 * `authority` must be the token administrator.
 */
export async function buildSetPoolInterfaceImplementation(
  router: PublicKey,
  authority: PublicKey,
  mint: PublicKey,
  interfaceVersion: 1 | 2,
  accountResolution: AccountResolution
): Promise<TransactionInstruction> {
  logger.debug(
    {
      router: router.toString(),
      mint: mint.toString(),
      interfaceVersion,
      accountResolution,
    },
    'Building set_pool_interface_implementation instruction locally'
  );

  const [tokenAdminRegistry] = deriveTokenAdminRegistryPda(router, mint);

  const accounts = new AccountBuilder()
    .addReadOnly(deriveRouterConfigPda(router)[0])
    .addWritable(tokenAdminRegistry)
    .addSigner(authority, true)
    .addReadOnly(eventAuthorityPda(router))
    .addReadOnly(router)
    .build();

  // SetPoolInterfaceImplementationParams: mint pubkey + interface_version u8 + ResolutionType enum
  const data = Buffer.concat([
    mint.toBuffer(),
    u8(interfaceVersion),
    u8(RESOLUTION_ORDINALS[accountResolution]),
  ]);

  return AnchorUtils.buildInstruction('set_pool_interface_implementation', router, accounts, data);
}

/**
 * Build `upgrade_token_admin_registry` locally: migrates the token's registry account to the
 * Router's latest layout, keeping administrator, pool, and account resolution. Permissionless —
 * `authority` only pays for the account's growth.
 */
export async function buildUpgradeTokenAdminRegistry(
  router: PublicKey,
  authority: PublicKey,
  mint: PublicKey
): Promise<TransactionInstruction> {
  logger.debug(
    { router: router.toString(), mint: mint.toString() },
    'Building upgrade_token_admin_registry instruction locally'
  );

  const [tokenAdminRegistry] = deriveTokenAdminRegistryPda(router, mint);

  const accounts = new AccountBuilder()
    .addReadOnly(deriveRouterConfigPda(router)[0])
    .addWritable(tokenAdminRegistry)
    .addReadOnly(mint)
    .addSigner(authority, true)
    .addReadOnly(SystemProgram.programId)
    .build();

  return AnchorUtils.buildInstruction(
    // The instruction kept the discriminator of its earlier name, which the IDL is generated under
    'upgrade_token_admin_registry_from_v1',
    router,
    accounts
  );
}

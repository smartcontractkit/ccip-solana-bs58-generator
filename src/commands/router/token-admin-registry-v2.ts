import type { TransactionOptions } from '../../types/index.js';
import {
  RouterSetPoolInterfaceImplementationArgsSchema,
  RouterUpgradeTokenAdminRegistryArgsSchema,
} from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { createChildLogger, logger } from '../../utils/logger.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { getManager } from '../../sdk/manager.js';
import { buildWithFallback } from '../../sdk/fallback.js';
import type {
  CommandContext,
  SetPoolInterfaceImplementationOptions,
  UpgradeTokenAdminRegistryOptions,
} from '../../types/command.js';
import {
  buildSetPoolInterfaceImplementation,
  buildUpgradeTokenAdminRegistry,
  requiredResolution,
} from '../../programs/router/token-admin-registry-v2.js';

/**
 * Router set-pool-interface-implementation: records in the token's TokenAdminRegistry which pool
 * interface its pool implements — the explicit step that opts a pool into CCIP 2.0 lanes
 * (`--interface-version 2`). `authority` must be the token administrator.
 *
 * The Router accepts exactly one account resolution per interface version; the flag defaults to
 * it (NoResolution for 1, WithoutExtendedLookupTable for 2).
 */
export async function setPoolInterfaceImplementationCommand(
  options: SetPoolInterfaceImplementationOptions,
  command: CommandContext
): Promise<void> {
  const cmdLogger = createChildLogger(logger, {
    command: 'router.set-pool-interface-implementation',
  });
  try {
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};

    const args = {
      programId: options.programId,
      mint: options.mint,
      authority: options.authority,
      interfaceVersion: options.interfaceVersion,
      ...(options.accountResolution !== undefined
        ? { accountResolution: options.accountResolution }
        : {}),
      rpcUrl: globalOptions.resolvedRpcUrl!,
    };
    const parsed = validateArgs(RouterSetPoolInterfaceImplementationArgsSchema, args);
    if (!parsed.success) {
      console.error(`❌ Invalid arguments: ${parsed.errors.join(', ')}`);
      process.exit(1);
    }
    const { programId, mint, authority, interfaceVersion, accountResolution, rpcUrl } = parsed.data;
    const rpc = rpcUrl ?? (globalOptions.resolvedRpcUrl as string);
    const resolution = accountResolution ?? requiredResolution(interfaceVersion);

    const transactionBuilder = new TransactionBuilder({ rpcUrl: rpc } satisfies TransactionOptions);

    console.log('🔄 Generating set_pool_interface_implementation transaction...');
    console.log(`   RPC URL: ${rpc}`);
    console.log(`   Router: ${programId.toString()}`);
    console.log(`   Mint: ${mint.toString()}`);
    console.log(`   Authority (token administrator): ${authority.toString()}`);
    console.log(
      `   Interface Version: ${interfaceVersion} (${interfaceVersion === 2 ? 'CCIP 2.0' : 'CCIP 1.6-compatible'})`
    );
    console.log(`   Account Resolution: ${resolution}`);

    // Build through the SDK, falling back to the local manual builder when the SDK's router
    // resolution (typeAndVersion on the router) cannot complete.
    const manager = await getManager(rpc);
    const instructions = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedSetPoolInterfaceImplementation({
          payer: authority.toBase58(),
          authority: authority.toBase58(),
          tokenAddress: mint.toBase58(),
          address: programId.toBase58(),
          interfaceVersion,
          ...(accountResolution !== undefined ? { accountResolution } : {}),
        }),
      async () => [
        await buildSetPoolInterfaceImplementation(
          programId,
          authority,
          mint,
          interfaceVersion,
          resolution
        ),
      ]
    );

    console.log('🔄 Building and simulating transaction...');
    await finalizeTransaction({
      txBuilder: transactionBuilder,
      instructions,
      payer: authority,
      instructionName: 'router.set_pool_interface_implementation',
      command,
    });
    console.log('   ✅ Transaction simulation completed');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: message }, 'set-pool-interface-implementation failed');
    console.error(`❌ ${message}`);
    process.exit(1);
  }
}

/**
 * Router upgrade-token-admin-registry: migrates the token's registry account to the Router's
 * latest layout, keeping administrator, pool, and account resolution. Permissionless — the
 * authority only pays for the account's growth. Required before
 * set-pool-interface-implementation when the registry predates the 2.0 layout.
 */
export async function upgradeTokenAdminRegistryCommand(
  options: UpgradeTokenAdminRegistryOptions,
  command: CommandContext
): Promise<void> {
  const cmdLogger = createChildLogger(logger, {
    command: 'router.upgrade-token-admin-registry',
  });
  try {
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};

    const args = {
      programId: options.programId,
      mint: options.mint,
      authority: options.authority,
      rpcUrl: globalOptions.resolvedRpcUrl!,
    };
    const parsed = validateArgs(RouterUpgradeTokenAdminRegistryArgsSchema, args);
    if (!parsed.success) {
      console.error(`❌ Invalid arguments: ${parsed.errors.join(', ')}`);
      process.exit(1);
    }
    const { programId, mint, authority, rpcUrl } = parsed.data;
    const rpc = rpcUrl ?? (globalOptions.resolvedRpcUrl as string);

    const transactionBuilder = new TransactionBuilder({ rpcUrl: rpc } satisfies TransactionOptions);

    console.log('🔄 Generating upgrade_token_admin_registry transaction...');
    console.log(`   RPC URL: ${rpc}`);
    console.log(`   Router: ${programId.toString()}`);
    console.log(`   Mint: ${mint.toString()}`);
    console.log(`   Authority (rent payer): ${authority.toString()}`);

    const manager = await getManager(rpc);
    const instructions = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedUpgradeTokenAdminRegistry({
          payer: authority.toBase58(),
          authority: authority.toBase58(),
          tokenAddress: mint.toBase58(),
          address: programId.toBase58(),
        }),
      async () => [await buildUpgradeTokenAdminRegistry(programId, authority, mint)]
    );

    console.log('🔄 Building and simulating transaction...');
    await finalizeTransaction({
      txBuilder: transactionBuilder,
      instructions,
      payer: authority,
      instructionName: 'router.upgrade_token_admin_registry',
      command,
    });
    console.log('   ✅ Transaction simulation completed');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: message }, 'upgrade-token-admin-registry failed');
    console.error(`❌ ${message}`);
    process.exit(1);
  }
}

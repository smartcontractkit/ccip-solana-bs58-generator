import type { TransactionOptions } from '../../types/index.js';
import { RouterOwnerProposeAdministratorArgsSchema } from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { createChildLogger, logger } from '../../utils/logger.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { getManager } from '../../sdk/manager.js';
import { buildWithFallback } from '../../sdk/fallback.js';
import { InstructionBuilder } from '../../programs/router/instructions.js';
import { getProgramConfig } from '../../types/program-registry.js';

export async function ownerProposeAdministratorCommand(
  options: {
    programId: string;
    mint: string;
    authority: string;
    tokenAdminRegistryAdmin: string;
  },
  command: {
    parent?: {
      parent?: { opts(): { resolvedRpcUrl?: string } };
      opts(): { resolvedRpcUrl?: string };
    };
  }
): Promise<void> {
  const cmdLogger = createChildLogger(logger, { command: 'router.owner-propose-administrator' });
  try {
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};
    const programConfig = getProgramConfig('router');
    if (!programConfig?.idl) {
      console.error('❌ Router IDL not available');
      process.exit(1);
    }

    // Validate and parse args
    const args = {
      programId: options.programId,
      mint: options.mint,
      authority: options.authority,
      tokenAdminRegistryAdmin: options.tokenAdminRegistryAdmin,
      rpcUrl: globalOptions.resolvedRpcUrl!,
    };
    const parsed = validateArgs(RouterOwnerProposeAdministratorArgsSchema, args);
    if (!parsed.success) {
      console.error(`❌ Invalid arguments: ${parsed.errors.join(', ')}`);
      process.exit(1);
    }
    const { programId, mint, authority, tokenAdminRegistryAdmin, rpcUrl } = parsed.data;
    const rpc = rpcUrl ?? (globalOptions.resolvedRpcUrl as string);

    const transactionOptions: TransactionOptions = { rpcUrl: rpc };
    const transactionBuilder = new TransactionBuilder(transactionOptions);

    console.log('🔄 Generating owner_propose_administrator transaction...');
    // Build through the SDK's registerAdmin (owner path), falling back to the local manual
    // builder when the SDK's on-chain validation cannot complete (registry/mint not readable).
    const manager = await getManager(rpc);
    const instructions = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedRegisterAdmin({
          payer: authority.toBase58(),
          authority: authority.toBase58(),
          tokenAddress: mint.toBase58(),
          address: programId.toBase58(),
          registrationMethod: 'owner',
          administrator: tokenAdminRegistryAdmin.toBase58(),
        }),
      async () => [
        await new InstructionBuilder(programId, programConfig.idl!).ownerProposeAdministrator(
          mint,
          authority,
          tokenAdminRegistryAdmin
        ),
      ]
    );

    console.log('🔄 Building and simulating transaction...');
    await finalizeTransaction({
      txBuilder: transactionBuilder,
      instructions,
      payer: authority!,
      instructionName: 'router.owner_propose_administrator',
      command,
    });
    console.log('   ✅ Transaction simulation completed');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: message }, 'ownerProposeAdministrator failed');
    if (error instanceof Error && error.stack) {
      cmdLogger.error({ stack: error.stack }, 'Stack trace');
    }
    console.error(`❌ ${message}`);
    process.exit(1);
  }
}

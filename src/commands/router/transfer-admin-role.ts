import type { TransactionOptions } from '../../types/index.js';
import { RouterTransferAdminRoleArgsSchema } from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { createChildLogger, logger } from '../../utils/logger.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { getManager } from '../../sdk/manager.js';
import { buildWithFallback } from '../../sdk/fallback.js';
import { InstructionBuilder } from '../../programs/router/instructions.js';
import { getProgramConfig } from '../../types/program-registry.js';

export async function transferAdminRoleCommand(
  options: {
    programId: string;
    mint: string;
    authority: string;
    newAdmin: string;
  },
  command: {
    parent?: {
      parent?: { opts(): { resolvedRpcUrl?: string } };
      opts(): { resolvedRpcUrl?: string };
    };
  }
): Promise<void> {
  const cmdLogger = createChildLogger(logger, { command: 'router.transfer-admin-role' });
  try {
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};
    const programConfig = getProgramConfig('router');
    if (!programConfig?.idl) {
      console.error('❌ Router IDL not available');
      process.exit(1);
    }

    const args = {
      programId: options.programId,
      mint: options.mint,
      authority: options.authority,
      newAdmin: options.newAdmin,
      rpcUrl: globalOptions.resolvedRpcUrl!,
    };
    const parsed = validateArgs(RouterTransferAdminRoleArgsSchema, args);
    if (!parsed.success) {
      console.error(`❌ Invalid arguments: ${parsed.errors.join(', ')}`);
      process.exit(1);
    }
    const { programId, mint, authority, newAdmin, rpcUrl } = parsed.data;
    const rpc = rpcUrl ?? (globalOptions.resolvedRpcUrl as string);

    const transactionOptions: TransactionOptions = { rpcUrl: rpc };
    const transactionBuilder = new TransactionBuilder(transactionOptions);

    console.log('🔄 Generating transfer_admin_role_token_admin_registry transaction...');
    // Build through the SDK, falling back to the local manual builder when the SDK's on-chain
    // validation cannot complete (registry not readable).
    const manager = await getManager(rpc);
    const instructions = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedTransferAdmin({
          payer: authority.toBase58(),
          authority: authority.toBase58(),
          tokenAddress: mint.toBase58(),
          address: programId.toBase58(),
          newAdmin: newAdmin.toBase58(),
        }),
      async () => [
        await new InstructionBuilder(
          programId,
          programConfig.idl!
        ).transferAdminRoleTokenAdminRegistry(mint, authority, newAdmin),
      ]
    );

    console.log('🔄 Building and simulating transaction...');
    await finalizeTransaction({
      txBuilder: transactionBuilder,
      instructions,
      payer: authority!,
      instructionName: 'router.transfer_admin_role_token_admin_registry',
      command,
    });
    console.log('   ✅ Transaction simulation completed');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: message }, 'transferAdminRole failed');
    if (error instanceof Error && error.stack) {
      cmdLogger.error({ stack: error.stack }, 'Stack trace');
    }
    console.error(`❌ ${message}`);
    process.exit(1);
  }
}

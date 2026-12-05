import type { TransactionOptions } from '../../types/index.js';
import { RemoveFromAllowListArgsSchema } from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { createChildLogger, logger } from '../../utils/logger.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { getManager } from '../../sdk/manager.js';
import { buildWithFallback } from '../../sdk/fallback.js';
import { getProgramConfig, type ProgramName } from '../../types/program-registry.js';
import type { CommandContext, RemoveFromAllowListOptions } from '../../types/command.js';
import { InstructionBuilder as BurnmintInstructionBuilder } from '../../programs/burnmint-token-pool/instructions.js';
import { InstructionBuilder as LockreleaseInstructionBuilder } from '../../programs/lockrelease-token-pool/instructions.js';

/**
 * Shared remove from allow list implementation
 */
export async function removeFromAllowList(
  options: RemoveFromAllowListOptions,
  command: CommandContext,
  programType: ProgramName
): Promise<void> {
  const cmdLogger = createChildLogger(logger, { command: `${programType}.remove-from-allow-list` });

  try {
    // Get global options and program config
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};
    const programConfig = getProgramConfig(programType);

    if (!programConfig?.idl) {
      console.error(`❌ ${programConfig.displayName} IDL not available`);
      process.exit(1);
    }

    // Validate arguments (this handles the PublicKey conversion)
    const parsed = validateArgs(RemoveFromAllowListArgsSchema, {
      programId: options.programId,
      mint: options.mint,
      authority: options.authority,
      remove: options.remove,
      rpcUrl: globalOptions.resolvedRpcUrl!,
    });

    if (!parsed.success) {
      console.error(`❌ Invalid arguments: ${parsed.errors.join(', ')}`);
      console.error('💡 Expected format:');
      console.error('   • Program ID: Base58 public key (44 characters)');
      console.error('   • Mint: Base58 public key (44 characters)');
      console.error('   • Authority: Base58 public key (44 characters)');
      console.error('   • Remove: JSON array of Base58 public keys');
      console.error('   • RPC URL: Valid HTTP/HTTPS URL');
      console.error('');
      console.error(
        'Example remove addresses: ["11111111111111111111111111111112", "33333333333333333333333333333334"]'
      );
      process.exit(1);
    }

    const { programId, mint, authority, remove, rpcUrl } = parsed.data;

    // Validate RPC connectivity
    const rpc = rpcUrl ?? (globalOptions.resolvedRpcUrl as string);

    // Build transaction
    const txOptions: TransactionOptions = { rpcUrl: rpc };
    const txBuilder = new TransactionBuilder(txOptions);

    // Show what we're about to do
    console.log('🔄 Generating removeFromAllowList transaction...');
    console.log(`   RPC URL: ${rpc}`);
    console.log(`   Program ID: ${programId.toString()}`);
    console.log(`   Mint: ${mint.toString()}`);
    console.log(`   Authority: ${authority.toString()}`);
    console.log(`   Addresses to remove: ${remove.length} addresses`);

    // Build through the SDK, falling back to the local manual builder when the pool state
    // is not readable on-chain (parity-tested to produce the same instruction).
    const manager = await getManager(rpc);
    const instructions = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedRemoveFromAllowlist({
          payer: authority.toBase58(),
          authority: authority.toBase58(),
          tokenAddress: mint.toBase58(),
          poolProgramAddress: programId.toBase58(),
          remove: remove.map(a => a.toBase58()),
        }),
      async () => {
        const builder =
          programType === 'burnmint-token-pool'
            ? new BurnmintInstructionBuilder(programId, programConfig.idl!)
            : new LockreleaseInstructionBuilder(programId, programConfig.idl!);
        return [await builder.removeFromAllowList(mint, authority, remove)];
      }
    );
    console.log('   ✅ Instruction built successfully');

    console.log('🔄 Building and simulating transaction...');
    const tx = await finalizeTransaction({
      txBuilder,
      instructions,
      payer: authority,
      instructionName: `${programType}.remove-from-allow-list`,
      command,
    });
    console.log('   ✅ Transaction simulation completed');

    cmdLogger.info(
      {
        transactionSize: `${Math.floor(tx.hex.length / 2)} bytes`,
        computeUnits: tx.metadata.computeUnits,
      },
      'removeFromAllowList command completed successfully'
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: message }, 'removeFromAllowList failed');

    if (error instanceof Error && error.stack) {
      cmdLogger.error({ stack: error.stack }, 'Stack trace');
    }

    // Provide helpful error messages for common issues
    if (message.includes('Non-base58 character')) {
      console.error('❌ Invalid Base58 public key format');
      console.error('💡 Expected format:');
      console.error('   • Program ID: Base58 public key (44 characters)');
      console.error('   • Mint: Base58 public key (44 characters)');
      console.error('   • Authority: Base58 public key (44 characters)');
      console.error('   Example: 11111111111111111111111111111112');
    } else if (message.includes('Invalid JSON')) {
      console.error('❌ Invalid JSON format');
      console.error('💡 Expected format:');
      console.error(
        '   • Remove: ["11111111111111111111111111111112", "33333333333333333333333333333334"]'
      );
      console.error('   • Must be valid JSON array of Base58 public keys');
    } else {
      console.error(`❌ ${message}`);
    }
    process.exit(1);
  }
}

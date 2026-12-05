import type { TransactionOptions } from '../../types/index.js';
import { EditChainConfigV2ArgsSchema } from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { createChildLogger, logger } from '../../utils/logger.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { getManager } from '../../sdk/manager.js';
import { buildWithFallback } from '../../sdk/fallback.js';
import { type ProgramName } from '../../types/program-registry.js';
import type { CommandContext, ChainConfigV2Options } from '../../types/command.js';
import { buildEditChainConfigV2 } from '../../programs/shared/chain-config-v2.js';
import { toChainConfigV2Params, toLocalParams } from './init-chain-config-v2.js';

/**
 * Shared edit chain config v2 implementation: replaces a lane's `ChainConfigV2`, reallocating
 * the PDA to fit the new CCV lists.
 *
 * Section semantics (mirroring the SDK): each of finality / fees / CCVs is replaced in full when
 * any of its flags is present, and kept at its current on-chain value when none is. The SDK
 * reads the current value at build time, so the instruction is built close to execution.
 */
export async function editChainConfigV2(
  options: ChainConfigV2Options,
  command: CommandContext,
  programType: ProgramName
): Promise<void> {
  const cmdLogger = createChildLogger(logger, {
    command: `${programType}.edit-chain-config-v2`,
  });

  try {
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};

    const args = {
      ...options,
      rpcUrl: globalOptions.resolvedRpcUrl!,
    };

    const validation = validateArgs(EditChainConfigV2ArgsSchema, args);
    if (!validation.success) {
      const errorMessage = `Invalid arguments: ${validation.errors.join(', ')}`;
      cmdLogger.error(errorMessage);
      console.error(`❌ ${errorMessage}`);
      process.exit(1);
    }

    const validatedArgs = validation.data;
    const rpcUrl = validatedArgs.rpcUrl || globalOptions.resolvedRpcUrl!;

    const sdkParams = toChainConfigV2Params(validatedArgs);

    const transactionOptions: TransactionOptions = { rpcUrl };
    const transactionBuilder = new TransactionBuilder(transactionOptions);

    console.log('🔄 Generating edit_chain_config_v2 transaction...');
    console.log(`   RPC URL: ${rpcUrl}`);
    console.log(`   Program ID: ${validatedArgs.programId.toString()}`);
    console.log(`   Mint: ${validatedArgs.mint.toString()}`);
    console.log(`   Authority: ${validatedArgs.authority.toString()}`);
    console.log(`   Remote Chain Selector: ${validatedArgs.remoteChainSelector}`);
    console.log(
      sdkParams.allowedFinality
        ? `   Allowed Finality: depth ${sdkParams.allowedFinality.finalityDepth}${sdkParams.allowedFinality.finalitySafe ? ' + safe head' : ''}`
        : '   Allowed Finality: keeping current on-chain value'
    );
    console.log(
      sdkParams.tokenTransferFeeConfig
        ? `   Transfer Fees: ${sdkParams.tokenTransferFeeConfig.isEnabled ? 'enabled' : 'disabled'}`
        : '   Transfer Fees: keeping current on-chain value'
    );
    console.log(
      sdkParams.ccvConfig
        ? "   CCV Config: provided (replaces the lane's CCVs in full)"
        : '   CCV Config: keeping current on-chain value'
    );

    // Build through the SDK, falling back to the local manual builder when the pool state is
    // not readable on-chain. The fallback writes the sections the flags name and zeroes the
    // rest — the SDK path is preferred whenever the RPC can read the lane's current config.
    const manager = await getManager(rpcUrl);
    const instructions = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedEditChainConfigV2({
          payer: validatedArgs.authority.toBase58(),
          authority: validatedArgs.authority.toBase58(),
          tokenAddress: validatedArgs.mint.toBase58(),
          poolProgramAddress: validatedArgs.programId.toBase58(),
          remoteChainSelector: validatedArgs.remoteChainSelector,
          ...sdkParams,
        }),
      async () => [
        await buildEditChainConfigV2(validatedArgs.programId, validatedArgs.authority, {
          mint: validatedArgs.mint,
          remoteChainSelector: validatedArgs.remoteChainSelector,
          ...toLocalParams(validatedArgs, sdkParams),
        }),
      ]
    );
    console.log('   ✅ Instruction built successfully');

    console.log('🔄 Building and simulating transaction...');
    const transaction = await finalizeTransaction({
      txBuilder: transactionBuilder,
      instructions,
      payer: validatedArgs.authority,
      instructionName: 'editChainConfigV2',
      command,
    });
    console.log('   ✅ Transaction simulation completed');

    cmdLogger.info(
      {
        transactionSize: `${Math.floor(transaction.hex.length / 2)} bytes`,
        computeUnits: transaction.metadata.computeUnits,
      },
      'editChainConfigV2 command completed successfully'
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: errorMessage }, 'editChainConfigV2 command failed');
    console.error(`❌ Error: ${errorMessage}`);
    process.exit(1);
  }
}

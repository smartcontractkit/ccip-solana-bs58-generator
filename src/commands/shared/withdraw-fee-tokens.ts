import type { TransactionOptions } from '../../types/index.js';
import { WithdrawFeeTokensArgsSchema } from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { createChildLogger, logger } from '../../utils/logger.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { getManager } from '../../sdk/manager.js';
import { buildWithFallback } from '../../sdk/fallback.js';
import { type ProgramName } from '../../types/program-registry.js';
import type { CommandContext, WithdrawFeeTokensOptions } from '../../types/command.js';
import { buildWithdrawFeeTokens } from '../../programs/shared/chain-config-v2.js';
import { detectTokenProgramId } from '../../utils/token.js';
import { createConnection } from '../../utils/connection.js';

/**
 * Shared withdraw-fee-tokens implementation: withdraws the fees a CCIP 2.0 pool accrued in one
 * fee token (LINK, wrapped SOL, or the pool's own mint for the in-token BPS fee) from the pool's
 * fee vault to the recipient's ATA, which is created first if missing.
 *
 * The SDK path prepends an idempotent recipient-ATA creation instruction; the local fallback
 * builds only the withdrawal, so the recipient's ATA must already exist on that path.
 */
export async function withdrawFeeTokens(
  options: WithdrawFeeTokensOptions,
  command: CommandContext,
  programType: ProgramName
): Promise<void> {
  const cmdLogger = createChildLogger(logger, {
    command: `${programType}.withdraw-fee-tokens`,
  });

  try {
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};
    const args = { ...options, rpcUrl: globalOptions.resolvedRpcUrl! };

    const validation = validateArgs(WithdrawFeeTokensArgsSchema, args);
    if (!validation.success) {
      console.error(`❌ Invalid arguments: ${validation.errors.join(', ')}`);
      process.exit(1);
    }
    const v = validation.data;
    const rpcUrl = v.rpcUrl || globalOptions.resolvedRpcUrl!;

    const transactionBuilder = new TransactionBuilder({ rpcUrl } satisfies TransactionOptions);

    console.log('🔄 Generating withdraw_fee_tokens transaction...');
    console.log(`   RPC URL: ${rpcUrl}`);
    console.log(`   Program ID: ${v.programId.toString()}`);
    console.log(`   Mint: ${v.mint.toString()}`);
    console.log(`   Authority: ${v.authority.toString()}`);
    console.log(`   Fee Token: ${v.feeTokenMint.toString()}`);
    console.log(`   Recipient: ${v.recipient.toString()}`);
    console.log(
      v.amount !== undefined ? `   Amount: ${v.amount}` : '   Amount: whole accrued balance'
    );

    const manager = await getManager(rpcUrl);
    const instructions = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedWithdrawFeeTokens({
          payer: v.authority.toBase58(),
          authority: v.authority.toBase58(),
          tokenAddress: v.mint.toBase58(),
          poolProgramAddress: v.programId.toBase58(),
          feeTokenAddress: v.feeTokenMint.toBase58(),
          recipient: v.recipient.toBase58(),
          ...(v.amount !== undefined ? { amount: v.amount } : {}),
        }),
      async () => {
        const feeTokenProgram = await detectTokenProgramId(
          createConnection(rpcUrl),
          v.feeTokenMint
        );
        return [
          await buildWithdrawFeeTokens(
            v.programId,
            v.authority,
            v.mint,
            v.feeTokenMint,
            v.recipient,
            v.amount ?? null,
            feeTokenProgram
          ),
        ];
      }
    );
    console.log('   ✅ Instruction built successfully');

    console.log('🔄 Building and simulating transaction...');
    const transaction = await finalizeTransaction({
      txBuilder: transactionBuilder,
      instructions,
      payer: v.authority,
      instructionName: 'withdrawFeeTokens',
      command,
    });
    console.log('   ✅ Transaction simulation completed');

    cmdLogger.info(
      { transactionSize: `${Math.floor(transaction.hex.length / 2)} bytes` },
      'withdraw-fee-tokens command completed successfully'
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: errorMessage }, 'withdraw-fee-tokens failed');
    console.error(`❌ Error: ${errorMessage}`);
    process.exit(1);
  }
}

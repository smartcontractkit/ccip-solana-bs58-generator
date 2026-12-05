import { Command } from 'commander';
import { createConnection } from './../../utils/connection.js';
import { validateArgs } from '../../utils/validation.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { getManager } from '../../sdk/manager.js';
import { buildWithFallback } from '../../sdk/fallback.js';
import { detectTokenProgramId } from '../../utils/token.js';
import { InstructionBuilder as SplInstructionBuilder } from '../../programs/spl-token/instructions.js';
import { SplTransferMintAuthorityArgsSchema } from '../../types/index.js';
import { logger } from '../../utils/logger.js';

export async function transferMintAuthorityCommand(
  options: Record<string, string>,
  command: Command
) {
  try {
    const global = command.parent?.opts() || {};
    const parsed = validateArgs(SplTransferMintAuthorityArgsSchema, {
      authority: options.authority,
      mint: options.mint,
      newMintAuthority: options.newMintAuthority,
      multisig: options.multisig,
      multisigSigners: options.multisigSigners,
      rpcUrl: global.resolvedRpcUrl,
    });
    if (!parsed.success) {
      console.error(`❌ Invalid arguments: ${parsed.errors.join(', ')}`);
      process.exit(1);
    }
    const rpcUrl = parsed.data.rpcUrl ?? (global.resolvedRpcUrl as string);

    const connection = createConnection(rpcUrl);
    const authority = parsed.data.authority;
    const mint = parsed.data.mint;
    const newMintAuthority = parsed.data.newMintAuthority;

    // Build through the SDK's setTokenAuthority (mint role), falling back to the local builder
    // when the mint cannot be read on-chain (the SDK validates the current authority up front).
    const manager = await getManager(rpcUrl);
    const ixs = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedSetTokenAuthority({
          payer: authority.toBase58(),
          authority: (parsed.data.multisig ?? authority).toBase58(),
          tokenAddress: mint.toBase58(),
          newAuthority: newMintAuthority.toBase58(),
          authorityTypes: ['mint'],
          multisigSigners: (parsed.data.multisigSigners ?? []).map(s => s.toBase58()),
        }),
      async () => {
        const tokenProgramId = await detectTokenProgramId(connection, mint);
        const builder = new SplInstructionBuilder(tokenProgramId);
        return [
          builder.transferMintAuthority(
            mint,
            parsed.data.multisig ?? authority,
            newMintAuthority,
            parsed.data.multisigSigners ?? []
          ),
        ];
      }
    );

    const tb = new TransactionBuilder({ rpcUrl });
    logger.info('🔄 Building and simulating transaction...');
    await finalizeTransaction({
      txBuilder: tb,
      instructions: ixs,
      payer: authority,
      instructionName: 'spl.transfer_mint_authority',
      command,
    });
    logger.info('✅ Transaction simulation completed');
  } catch (error) {
    logger.error('❌ Failed to transfer mint authority');
    logger.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    if (error instanceof Error && error.stack) {
      logger.error(`Stack trace: ${error.stack}`);
    }
    console.error('❌ Failed to transfer mint authority.');
    console.error('💡 Check your parameters, mint address, and RPC connection.');
    process.exit(1);
  }
}

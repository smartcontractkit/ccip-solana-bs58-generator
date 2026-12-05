import { Command } from 'commander';
import { PublicKey } from '@solana/web3.js';
import { createConnection } from './../../utils/connection.js';
import { validateArgs } from '../../utils/validation.js';
import { RouterCreateLookupTableArgsSchema } from '../../types/index.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { TransactionDisplay } from '../../utils/display.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { getManager } from '../../sdk/manager.js';
import { buildResultWithFallback } from '../../sdk/fallback.js';
import { buildCreateAndExtendAlt } from '../../utils/alt.js';
import { logger } from '../../utils/logger.js';

export async function createLookupTableCommand(options: Record<string, string>, command: Command) {
  try {
    const parent = command.parent!;
    const globalOptions = parent.opts();

    const parsed = validateArgs(RouterCreateLookupTableArgsSchema, {
      programId: options.programId,
      feeQuoterProgramId: options.feeQuoterProgramId,
      poolProgramId: options.poolProgramId,
      mint: options.mint,
      authority: options.authority,
      additionalAddresses: options.additionalAddresses,
      rpcUrl: globalOptions.resolvedRpcUrl,
    });

    if (!parsed.success) {
      console.error(`❌ Invalid arguments: ${parsed.errors.join(', ')}`);
      process.exit(1);
    }
    const rpcUrl = parsed.data.rpcUrl ?? globalOptions.resolvedRpcUrl!;

    console.log('🔄 Generating create_lookup_table transaction...');

    const connection = createConnection(rpcUrl);
    // Build through the SDK's createLookupTable (createAndExtend), falling back to the local
    // builder when the SDK cannot resolve the pool state on-chain — the CLI accepts explicit
    // --fee-quoter-program-id and works before the pool exists, which the SDK path cannot.
    const manager = await getManager(rpcUrl);
    const { instructions, lookupTableAddress } = await buildResultWithFallback(
      manager,
      async m => {
        const unsigned = await m.generateUnsignedCreateLookupTable({
          payer: parsed.data.authority.toBase58(),
          authority: parsed.data.authority.toBase58(),
          tokenAddress: parsed.data.mint.toBase58(),
          poolProgramAddress: parsed.data.poolProgramId.toBase58(),
          additionalAddresses: parsed.data.additionalAddresses.map(a => a.toBase58()),
        });
        return {
          instructions: unsigned.instructions,
          lookupTableAddress: new PublicKey(unsigned.lookupTableAddress),
        };
      },
      () =>
        buildCreateAndExtendAlt({
          connection,
          authority: parsed.data.authority,
          routerProgramId: parsed.data.programId,
          feeQuoterProgramId: parsed.data.feeQuoterProgramId,
          poolProgramId: parsed.data.poolProgramId,
          tokenMint: parsed.data.mint,
          additionalAddresses: parsed.data.additionalAddresses,
        })
    );

    const txBuilder = new TransactionBuilder({ rpcUrl });
    console.log('🔄 Building and simulating transaction...');
    await finalizeTransaction({
      txBuilder,
      instructions,
      payer: parsed.data.authority,
      instructionName: 'router.create_lookup_table',
      command,
    });

    console.log(`📮 Derived Lookup Table Address: ${lookupTableAddress.toBase58()}`);

    // The slot-expiry timing constraint only applies to the Base58 → Squads flow, where a human
    // imports and executes the transaction later. In --execute mode the EOA signs immediately, so
    // there is no race and the companion tool is not needed.
    if (!globalOptions.execute) {
      console.log('   ✅ Transaction simulation completed');
      console.log('');
      console.log('⚠️  ALT CREATION TIMING CONSTRAINT');
      console.log('   This transaction must be imported AND executed within ~3.5 minutes');
      console.log(
        '   (512 slots) due to slot-dependent address derivation. Treat it as immediate.'
      );
      console.log('');
      console.log('💡 RECOMMENDED: Use the companion tool for immediate execution:');
      console.log(
        `   pnpm create-alt --keypair <EOA_KEYPAIR> --authority ${parsed.data.authority.toBase58()} \\`
      );
      console.log(`     --program-id ${parsed.data.programId.toBase58()} \\`);
      console.log(`     --fee-quoter-program-id ${parsed.data.feeQuoterProgramId.toBase58()} \\`);
      console.log(`     --pool-program-id ${parsed.data.poolProgramId.toBase58()} \\`);
      console.log(`     --mint ${parsed.data.mint.toBase58()} \\`);
      console.log(`     --env ${globalOptions.environment || 'mainnet'}`);
      console.log('');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof Error && error.stack) {
      logger.error(`Stack trace: ${error.stack}`);
    }
    TransactionDisplay.displayError(message);
    process.exitCode = 1;
  }
}

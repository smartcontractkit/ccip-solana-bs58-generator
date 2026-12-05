import type { TransactionOptions } from '../../types/index.js';
import { createConnection } from './../../utils/connection.js';
import { ProvideLiquidityArgsSchema } from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { createChildLogger, logger } from '../../utils/logger.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { getManager } from '../../sdk/manager.js';
import { buildWithFallback } from '../../sdk/fallback.js';
import { getProgramConfig } from '../../types/program-registry.js';
import type { CommandContext, ProvideLiquidityOptions } from '../../types/command.js';
import { InstructionBuilder } from '../../programs/lockrelease-token-pool/instructions.js';
import { detectTokenProgramId } from '../../utils/token.js';
import { type TransactionInstruction } from '@solana/web3.js';
import { getAccount, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { AccountDerivation } from '../../programs/lockrelease-token-pool/accounts.js';

/**
 * Provide liquidity command for lockrelease token pool
 */
export async function provideLiquidityCommand(
  options: ProvideLiquidityOptions,
  command: CommandContext
): Promise<void> {
  const cmdLogger = createChildLogger(logger, {
    command: 'lockrelease.provide-liquidity',
  });

  try {
    // Get global options from parent command
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};

    // Log command start
    cmdLogger.info(
      {
        programId: options.programId,
        mint: options.mint,
        authority: options.authority,
        amount: options.amount,
        globalOptions,
      },
      'Starting provideLiquidity command'
    );

    // Parse and validate arguments
    const args = {
      programId: options.programId,
      mint: options.mint,
      authority: options.authority,
      amount: options.amount,
      autoApprove: options.autoApprove === true,
      rpcUrl: globalOptions.resolvedRpcUrl!,
    };

    const validation = validateArgs(ProvideLiquidityArgsSchema, args);
    if (!validation.success) {
      const errorMessage = `Invalid arguments: ${validation.errors.join(', ')}`;
      cmdLogger.error(errorMessage);
      console.error(`❌ ${errorMessage}`);
      console.error('💡 Expected format:');
      console.error('   • Program ID: Base58 public key (44 characters)');
      console.error('   • Mint: Base58 public key (44 characters)');
      console.error('   • Authority: Base58 public key (44 characters, must be rebalancer)');
      console.error('   • Amount: Positive number (in smallest token units)');
      console.error('   • RPC URL: Valid HTTP/HTTPS URL');
      process.exit(1);
    }

    const validatedArgs = validation.data;
    const rpcUrl = validatedArgs.rpcUrl || globalOptions.resolvedRpcUrl!;

    // Load IDL and validate instruction exists
    cmdLogger.debug('Loading IDL and validating instruction');
    const programConfig = getProgramConfig('lockrelease-token-pool');
    if (!programConfig?.idl) {
      const errorMessage = 'Lockrelease token pool IDL not available';
      cmdLogger.error(errorMessage);
      console.error(`❌ ${errorMessage}`);
      process.exit(1);
    }

    // Detect token program on-chain
    console.log('🔍 Detecting token program...');
    const connection = createConnection(rpcUrl);
    const tokenProgram = await detectTokenProgramId(connection, validatedArgs.mint);
    console.log(`   ✅ Detected token program: ${tokenProgram.toString()}`);

    // Derive rebalancer's Associated Token Account
    console.log('🔍 Deriving rebalancer Associated Token Account...');
    const userTokenAccount = getAssociatedTokenAddressSync(
      validatedArgs.mint,
      validatedArgs.authority, // Use authority (rebalancer) address
      true, // allowOwnerOffCurve
      tokenProgram
    );
    console.log(`   ✅ Rebalancer ATA: ${userTokenAccount.toString()}`);

    // Create transaction builder
    const transactionOptions: TransactionOptions = {
      rpcUrl,
    };

    const transactionBuilder = new TransactionBuilder(transactionOptions);

    // Create instruction builder
    const instructionBuilder = new InstructionBuilder(validatedArgs.programId, programConfig.idl!);

    // Show what we're about to do
    console.log('🔄 Generating provideLiquidity transaction...');
    console.log(`   RPC URL: ${rpcUrl}`);
    console.log(`   Program ID: ${validatedArgs.programId.toString()}`);
    console.log(`   Mint: ${validatedArgs.mint.toString()}`);
    console.log(`   Authority (Rebalancer): ${validatedArgs.authority.toString()}`);
    console.log(`   Amount: ${validatedArgs.amount.toString()}`);
    console.log(`   Rebalancer Token Account (ATA): ${userTokenAccount.toString()}`);
    console.log(`   Token Program: ${tokenProgram.toString()}`);

    // Build through the SDK, falling back to the local manual builder when the pool state
    // is not readable on-chain (parity-tested to produce the same instruction). The SDK also
    // validates the rebalancer role, delegation, and balance up front.
    const manager = await getManager(rpcUrl);
    const sdkInstructions = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedProvideLiquidity({
          payer: validatedArgs.authority.toBase58(),
          authority: validatedArgs.authority.toBase58(),
          tokenAddress: validatedArgs.mint.toBase58(),
          poolProgramAddress: validatedArgs.programId.toBase58(),
          amount: validatedArgs.amount,
          includeApproval: validatedArgs.autoApprove === true,
        }),
      async () => [
        await instructionBuilder.provideLiquidity(
          validatedArgs.mint,
          validatedArgs.authority,
          validatedArgs.amount,
          tokenProgram,
          userTokenAccount
        ),
      ]
    );
    console.log('   ✅ Instruction built successfully');

    // provide_liquidity passes the pool signer PDA as the transfer authority, and that PDA does not
    // own the rebalancer's ATA, so it moves the tokens as a delegate. The transfer spends the
    // allowance and SPL clears the delegate at zero, so this is not one-time setup; a `ccipSend`
    // also approves the router's fee-billing signer on the same ATA, replacing it. Either way the
    // failure is a bare `owner does not match` (SPL 0x4) raised inside the CPI.
    const [poolSigner] = AccountDerivation.derivePoolSignerPda(
      validatedArgs.programId,
      validatedArgs.mint
    );
    const instructions: TransactionInstruction[] = [];

    if (validatedArgs.autoApprove) {
      // The SDK already prepended the Approve (includeApproval); nothing to add here.
      console.log('🔑 --auto-approve: Approve for the pool signer PDA included by the SDK');
    } else if (sdkInstructions.length === 1) {
      // Read the delegation the transfer will rely on and report it here; the CPI's 0x4 names
      // neither the delegate nor the amount.
      const account = await getAccount(connection, userTokenAccount, undefined, tokenProgram);
      const delegated = account.delegate?.equals(poolSigner) ? account.delegatedAmount : 0n;
      if (delegated < validatedArgs.amount) {
        console.error('❌ The rebalancer ATA does not delegate enough to the pool signer PDA');
        console.error(`   ATA:             ${userTokenAccount.toString()}`);
        console.error(`   Pool signer PDA: ${poolSigner.toString()}`);
        console.error(`   Delegate:        ${account.delegate?.toString() ?? 'none'}`);
        console.error(`   Delegated:       ${delegated}  (need ${validatedArgs.amount})`);
        console.error('💡 Approve immediately before providing, or pass --auto-approve:');
        console.error(
          `   spl-token --instruction approve --mint ${validatedArgs.mint.toString()} ` +
            `--authority ${validatedArgs.authority.toString()} --delegate ${poolSigner.toString()} ` +
            `--amount ${validatedArgs.amount}`
        );
        process.exit(1);
      }
    }
    instructions.push(...sdkInstructions);

    // Build the complete transaction
    console.log('🔄 Building and simulating transaction...');
    const transaction = await finalizeTransaction({
      txBuilder: transactionBuilder,
      instructions,
      payer: validatedArgs.authority,
      instructionName: 'provideLiquidity',
      command,
    });
    console.log('   ✅ Transaction simulation completed');

    cmdLogger.info(
      {
        transactionSize: `${Math.floor(transaction.hex.length / 2)} bytes`,
        computeUnits: transaction.metadata.computeUnits,
      },
      'provideLiquidity command completed successfully'
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: errorMessage }, 'provideLiquidity command failed');
    if (error instanceof Error && error.stack) {
      cmdLogger.error({ stack: error.stack }, 'Stack trace');
    }

    // Provide helpful error messages
    if (errorMessage.includes('Non-base58 character')) {
      console.error('❌ Invalid Base58 public key format');
      console.error('💡 All public keys must be 44 characters in Base58 format');
    } else if (errorMessage.includes('Amount must be positive')) {
      console.error('❌ Invalid amount');
      console.error('💡 Amount must be a positive number in smallest token units');
    } else if (errorMessage.includes('Token program')) {
      console.error('❌ Token program detection failed');
      console.error('💡 Make sure the mint address exists on-chain');
    } else {
      console.error(`❌ Error: ${errorMessage}`);
    }
    process.exit(1);
  }
}

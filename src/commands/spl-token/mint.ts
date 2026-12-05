import { Command } from 'commander';
import { createConnection } from './../../utils/connection.js';
import { PublicKey } from '@solana/web3.js';
import { getAccount } from '@solana/spl-token';
import { detectTokenProgramId, findAssociatedTokenAddress } from '../../utils/token.js';
import { SplMintArgsSchema } from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { getManager } from '../../sdk/manager.js';
import { buildWithFallback } from '../../sdk/fallback.js';
import { logger } from '../../utils/logger.js';
import { InstructionBuilder as SplInstructionBuilder } from '../../programs/spl-token/instructions.js';

export async function mintCommand(options: Record<string, string>, command: Command) {
  try {
    const global = command.parent?.opts() || {};
    const parsed = validateArgs(SplMintArgsSchema, {
      authority: options.authority,
      mint: options.mint,
      recipient: options.recipient,
      amount: options.amount,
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
    const recipient = parsed.data.recipient;
    const amount = parsed.data.amount;

    // Detect token program on-chain (unless overridden)
    const detectedProgram = await detectTokenProgramId(connection, mint);
    const tokenProgramId = detectedProgram;

    // Compute ATA; do NOT create on-chain, only warn if missing
    const recipientAta = findAssociatedTokenAddress(mint, recipient, tokenProgramId);

    let ataExists = false;
    try {
      await getAccount(connection, recipientAta, 'confirmed', tokenProgramId);
      ataExists = true;
    } catch {
      ataExists = false;
    }

    if (!ataExists) {
      logger.warn(
        {
          recipient: recipient.toBase58(),
          recipientAta: recipientAta.toBase58(),
          tokenProgramId: tokenProgramId.toBase58(),
        },
        'Recipient ATA does not exist. Mint will fail if the token account is missing.'
      );
    }

    // Support mint with or without SPL token multisig
    let mintAuthority: PublicKey;
    let additionalSigners: PublicKey[] = [];
    if (parsed.data.multisig) {
      mintAuthority = parsed.data.multisig;
      additionalSigners = parsed.data.multisigSigners ?? [];
    } else {
      mintAuthority = authority;
    }

    // Build through the SDK's mintTokens, falling back to the local builder when the recipient
    // ATA cannot be read on-chain — the CLI deliberately allows encoding a mint whose recipient
    // account appears later (Squads execution), where the SDK refuses.
    const manager = await getManager(rpcUrl);
    const ixs = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedMintTokens({
          payer: authority.toBase58(),
          authority: mintAuthority.toBase58(),
          tokenAddress: mint.toBase58(),
          recipient: recipient.toBase58(),
          amount,
          multisigSigners: additionalSigners.map(s => s.toBase58()),
        }),
      async () => {
        const splIxBuilder = new SplInstructionBuilder(tokenProgramId);
        return [splIxBuilder.mintTo(mint, recipientAta, mintAuthority, amount, additionalSigners)];
      }
    );

    const tb = new TransactionBuilder({ rpcUrl });
    logger.info('🔄 Building and simulating transaction...');
    await finalizeTransaction({
      txBuilder: tb,
      instructions: ixs,
      payer: authority,
      instructionName: 'spl.mint',
      command,
    });
    logger.info('✅ Transaction simulation completed');
  } catch (error) {
    logger.error('❌ Failed to mint tokens');
    logger.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    if (error instanceof Error && error.stack) {
      logger.error(`Stack trace: ${error.stack}`);
    }
    console.error('❌ Failed to mint tokens.');
    console.error('💡 Check your parameters, multisig configuration, and RPC connection.');
    process.exit(1);
  }
}

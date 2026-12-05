import { Command } from 'commander';
import { createConnection } from './../../utils/connection.js';
import { Connection, PublicKey, TransactionInstruction } from '@solana/web3.js';
import { validateArgs } from '../../utils/validation.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { getManager } from '../../sdk/manager.js';
import { buildResultWithFallback } from '../../sdk/fallback.js';
import { CreateMintArgsSchema } from '../../types/index.js';
import { logger } from '../../utils/logger.js';
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { findAssociatedTokenAddress } from '../../utils/token.js';
import { InstructionBuilder as SplInstructionBuilder } from '../../programs/spl-token/instructions.js';

// Type for validated create mint parameters
type CreateMintParams = {
  authority: PublicKey;
  decimals: number;
  tokenProgram: 'spl-token' | 'token-2022';
  withMetaplex: boolean;
  metadata?: 'none' | 'metaplex' | 'token-2022' | undefined;
  name?: string | undefined;
  symbol?: string | undefined;
  uri?: string | undefined;
  initialSupply?: bigint | undefined;
  recipient?: PublicKey | undefined;
};

// Metaplex UMI imports
import { createUmi } from '@metaplex-foundation/umi-bundle-defaults';
import {
  mplTokenMetadata,
  findMetadataPda,
  createV1,
  TokenStandard,
} from '@metaplex-foundation/mpl-token-metadata';
import { mplToolbox } from '@metaplex-foundation/mpl-toolbox';
import {
  publicKey as umiPk,
  signerIdentity,
  createNoopSigner,
  percentAmount,
} from '@metaplex-foundation/umi';
import { toWeb3JsInstruction } from '@metaplex-foundation/umi-web3js-adapters';

export async function createMintCommand(options: Record<string, string>, command: Command) {
  const global = command.parent?.opts() || {};

  const parsed = validateArgs(CreateMintArgsSchema, {
    authority: options.authority,
    decimals: options.decimals ? parseInt(options.decimals, 10) : undefined,
    name: options.name,
    symbol: options.symbol,
    uri: options.uri,
    tokenProgram: options.tokenProgram,
    withMetaplex: options.withMetaplex === 'true',
    metadata: options.metadata,
    initialSupply: options.initialSupply,
    recipient: options.recipient,
    rpcUrl: global.resolvedRpcUrl,
  });

  if (!parsed.success) {
    console.error(`❌ Invalid arguments: ${parsed.errors.join(', ')}`);
    process.exit(1);
  }

  const rpcUrl = parsed.data.rpcUrl ?? (global.resolvedRpcUrl as string);

  const connection = createConnection(rpcUrl);

  // Validate parameters
  await validateCreateMintParameters(parsed.data);

  // `--metadata` is the explicit form; `--with-metaplex true` remains as its alias.
  if (resolveMetadataBackend(parsed.data) === 'metaplex') {
    // Metadata in a separate Metaplex PDA
    await createMintWithMetaplex(parsed.data, rpcUrl, command);
  } else {
    // Plain mint, or Token-2022 with metadata embedded in the mint account
    await createPlainMint(parsed.data, connection, rpcUrl, command);
  }
}

/**
 * Which metadata backend to use: the explicit --metadata flag wins, then --with-metaplex.
 */
export function resolveMetadataBackend(params: {
  metadata?: 'none' | 'metaplex' | 'token-2022' | undefined;
  withMetaplex: boolean;
}): 'none' | 'metaplex' | 'token-2022' {
  if (params.metadata) return params.metadata;
  return params.withMetaplex ? 'metaplex' : 'none';
}

/**
 * Validate create mint parameters for consistency and requirements
 */
async function validateCreateMintParameters(params: CreateMintParams): Promise<void> {
  logger.info('🔍 Validating create mint parameters...');

  // Validate token program
  const tokenProgramId =
    params.tokenProgram === 'token-2022' ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
  logger.info(`📋 Token Program: ${params.tokenProgram} (${tokenProgramId.toBase58()})`);

  // Validate decimals
  if (params.decimals < 0 || params.decimals > 255) {
    console.error('❌ Decimals must be between 0 and 255');
    process.exit(1);
  }
  logger.info(`📋 Decimals: ${params.decimals}`);

  // Validate metadata parameters for whichever backend was selected
  const backend = resolveMetadataBackend(params);
  if (backend === 'token-2022' && params.tokenProgram !== 'token-2022') {
    console.error(
      '❌ --metadata token-2022 embeds metadata in the mint via the TokenMetadata extension, which requires --token-program token-2022'
    );
    console.error('💡 For an spl-token (legacy) mint use --metadata metaplex');
    process.exit(1);
  }
  if (backend !== 'none') {
    const label = backend === 'metaplex' ? 'Metaplex' : 'Token-2022 embedded';
    if (!params.name || params.name.length > 32) {
      console.error(`❌ Name is required and must be ≤32 characters when using ${label} metadata`);
      process.exit(1);
    }
    if (!params.symbol || params.symbol.length > 10) {
      console.error(
        `❌ Symbol is required and must be ≤10 characters when using ${label} metadata`
      );
      process.exit(1);
    }
    if (!params.uri) {
      console.error(`❌ URI is required when using ${label} metadata`);
      process.exit(1);
    }
    logger.info(`📋 ${label} metadata enabled`);
    logger.info(`   Name: "${params.name}"`);
    logger.info(`   Symbol: "${params.symbol}"`);
    logger.info(`   URI: ${params.uri}`);
  } else {
    logger.info(`📋 Plain mint (no metadata)`);
  }

  // Validate initial supply parameters
  if (params.initialSupply && params.initialSupply > 0) {
    if (!params.recipient) {
      console.error('❌ Recipient is required when initial supply > 0');
      process.exit(1);
    }
    logger.info(`📋 Initial supply: ${params.initialSupply.toString()} smallest units`);
    logger.info(`📋 Recipient: ${params.recipient.toBase58()}`);
  } else {
    logger.info(`📋 No initial supply`);
  }

  logger.info('✅ Parameter validation completed');
}

/**
 * Create a mint with Metaplex metadata using the SDK's deployToken
 */
async function createMintWithMetaplex(
  params: CreateMintParams,
  rpcUrl: string,
  command: Command
): Promise<void> {
  try {
    logger.info('🎨 Creating mint with Metaplex metadata...');

    // Build through the SDK's deployToken (withMetaplex), which produces the same instruction
    // sequence the local builder did: createAccountWithSeed, initializeMint, Metaplex createV1.
    // The local builder remains the fallback when the SDK path cannot complete.
    const manager = await getManager(rpcUrl);
    const { instructions, tokenAddress } = await buildResultWithFallback(
      manager,
      m =>
        m.generateUnsignedDeployToken({
          payer: params.authority.toBase58(),
          decimals: params.decimals,
          tokenProgram: params.tokenProgram,
          withMetaplex: true,
          name: params.name!,
          symbol: params.symbol!,
          ...(params.uri ? { uri: params.uri } : {}),
          ...(params.initialSupply && params.initialSupply > 0n
            ? { preMint: params.initialSupply, preMintRecipient: params.recipient!.toBase58() }
            : {}),
        }),
      async () => {
        const tokenProgramId =
          params.tokenProgram === 'token-2022' ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
        const seed = `mint_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
        const mintAddress = await PublicKey.createWithSeed(params.authority, seed, tokenProgramId);

        const umi = createUmi(rpcUrl)
          .use(mplTokenMetadata())
          .use(mplToolbox())
          .use(signerIdentity(createNoopSigner(umiPk(params.authority.toBase58()))));

        const umiMintPk = umiPk(mintAddress.toBase58());

        logger.info(`📋 Generated mint address: ${mintAddress.toBase58()}`);
        logger.info(`📋 Mint seed: ${seed}`);

        const connection = createConnection(rpcUrl);
        const builder = new SplInstructionBuilder(tokenProgramId);

        const createMintInstructions = await builder.createMintWithSeed(
          mintAddress,
          params.authority,
          seed,
          params.authority,
          params.decimals,
          connection
        );

        findMetadataPda(umi, { mint: umiMintPk });
        const metadataBuilder = createV1(umi, {
          mint: umiMintPk,
          authority: umi.identity,
          name: params.name!,
          symbol: params.symbol!,
          uri: params.uri!,
          sellerFeeBasisPoints: percentAmount(0),
          decimals: params.decimals,
          splTokenProgram: umiPk(tokenProgramId.toBase58()),
          tokenStandard: TokenStandard.Fungible,
        });
        const allInstructions = metadataBuilder.getInstructions();
        const lastInstruction = allInstructions[allInstructions.length - 1];
        if (!lastInstruction) {
          throw new Error('No metadata instruction generated');
        }
        const metadataInstruction = toWeb3JsInstruction(lastInstruction);

        const instructions: TransactionInstruction[] = [
          ...createMintInstructions,
          metadataInstruction,
        ];

        if (params.initialSupply && params.initialSupply > 0n) {
          const recipientAta = findAssociatedTokenAddress(
            mintAddress,
            params.recipient!,
            tokenProgramId
          );
          instructions.push(
            builder.createAssociatedTokenAccountWithAddress(
              params.authority,
              recipientAta,
              params.recipient!,
              mintAddress
            )
          );
          instructions.push(
            builder.mintTo(mintAddress, recipientAta, params.authority, params.initialSupply)
          );
        }
        return { instructions, tokenAddress: mintAddress.toBase58() };
      }
    );
    logger.info(`📋 Generated mint address: ${tokenAddress}`);

    // Build transaction
    const tb = new TransactionBuilder({ rpcUrl });
    logger.info('🔄 Building and simulating transaction...');

    await finalizeTransaction({
      txBuilder: tb,
      instructions,
      payer: params.authority,
      instructionName: 'spl-token.create_mint_with_metaplex',
      command,
    });

    logger.info('✅ Transaction simulation completed');
  } catch (error) {
    logger.error('❌ Failed to create mint with Metaplex metadata');
    logger.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    if (error instanceof Error && error.stack) {
      logger.error(`Stack trace: ${error.stack}`);
    }
    console.error('❌ Failed to create mint with Metaplex metadata.');
    console.error('💡 Check your parameters and RPC connection.');
    process.exit(1);
  }
}

/**
 * Create a plain mint without metadata
 */
async function createPlainMint(
  params: CreateMintParams,
  connection: Connection,
  rpcUrl: string,
  command: Command
): Promise<void> {
  try {
    logger.info(
      resolveMetadataBackend(params) === 'token-2022'
        ? '🪙 Creating Token-2022 mint with embedded metadata...'
        : '🪙 Creating plain mint (no metadata)...'
    );

    const tokenProgramId =
      params.tokenProgram === 'token-2022' ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    logger.info(`📋 Using token program: ${tokenProgramId.toBase58()}`);

    const backend = resolveMetadataBackend(params);

    // The `none` backend builds through the SDK's deployToken (same createAccountWithSeed +
    // initializeMint sequence, plus optional pre-mint); the token-2022 embedded-metadata backend
    // has no SDK equivalent and stays entirely local.
    if (backend === 'none') {
      const manager = await getManager(rpcUrl);
      const { instructions, tokenAddress } = await buildResultWithFallback(
        manager,
        m =>
          m.generateUnsignedDeployToken({
            payer: params.authority.toBase58(),
            decimals: params.decimals,
            tokenProgram: params.tokenProgram,
            withMetaplex: false,
            ...(params.initialSupply && params.initialSupply > 0n
              ? { preMint: params.initialSupply, preMintRecipient: params.recipient!.toBase58() }
              : {}),
          }),
        async () => {
          const seed = `mint_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
          const mintAddress = await PublicKey.createWithSeed(
            params.authority,
            seed,
            tokenProgramId
          );
          logger.info(`📋 Generated mint address: ${mintAddress.toBase58()}`);
          logger.info(`📋 Mint seed: ${seed}`);

          const builder = new SplInstructionBuilder(tokenProgramId);
          const instructions: TransactionInstruction[] = [];
          const createMintInstructions = await builder.createMintWithSeed(
            mintAddress,
            params.authority,
            seed,
            params.authority,
            params.decimals,
            connection
          );
          instructions.push(...createMintInstructions);

          if (params.initialSupply && params.initialSupply > 0n) {
            const recipientAta = findAssociatedTokenAddress(
              mintAddress,
              params.recipient!,
              tokenProgramId
            );
            instructions.push(
              builder.createAssociatedTokenAccountWithAddress(
                params.authority,
                recipientAta,
                params.recipient!,
                mintAddress
              )
            );
            instructions.push(
              builder.mintTo(mintAddress, recipientAta, params.authority, params.initialSupply)
            );
          }
          return { instructions, tokenAddress: mintAddress.toBase58() };
        }
      );
      logger.info(`📋 Generated mint address: ${tokenAddress}`);

      const tb = new TransactionBuilder({ rpcUrl });
      logger.info('🔄 Building and simulating transaction...');

      await finalizeTransaction({
        txBuilder: tb,
        instructions,
        payer: params.authority,
        instructionName: 'spl-token.create_mint',
        command,
      });

      logger.info('✅ Transaction simulation completed');
      return;
    }

    // Token-2022 embedded metadata: local-only path (no SDK equivalent).
    const seed = `mint_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const mintAddress = await PublicKey.createWithSeed(params.authority, seed, tokenProgramId);
    logger.info(`📋 Generated mint address: ${mintAddress.toBase58()}`);
    logger.info(`📋 Mint seed: ${seed}`);

    const builder = new SplInstructionBuilder(tokenProgramId);
    const instructions: TransactionInstruction[] = [];

    // Create mint account and initialize
    const createMintInstructions = await builder.createMintWithSeed(
      mintAddress,
      params.authority,
      seed,
      params.authority, // freeze authority = mint authority
      params.decimals,
      connection,
      {
        name: params.name!,
        symbol: params.symbol!,
        uri: params.uri!,
        updateAuthority: params.authority,
      }
    );
    instructions.push(...createMintInstructions);

    // Handle initial supply if specified
    if (params.initialSupply && params.initialSupply > 0) {
      logger.info('💰 Adding initial supply mint instructions...');

      logger.debug(`🔧 Mint address: ${mintAddress.toBase58()}`);
      logger.debug(`🔧 Recipient: ${params.recipient!.toBase58()}`);
      logger.debug(`🔧 Token program: ${tokenProgramId.toBase58()}`);

      // Create ATA and mint instructions - let the builder handle ATA address calculation
      logger.info(`📋 Creating ATA and mint instructions for initial supply`);

      try {
        // Calculate ATA address manually to avoid validation issues
        const recipientAta = findAssociatedTokenAddress(
          mintAddress,
          params.recipient!,
          tokenProgramId
        );

        // Create ATA instruction
        const createAtaIx = builder.createAssociatedTokenAccountWithAddress(
          params.authority,
          recipientAta,
          params.recipient!,
          mintAddress
        );
        instructions.push(createAtaIx);

        // Add mint to instruction
        const mintToIx = builder.mintTo(
          mintAddress,
          recipientAta,
          params.authority,
          params.initialSupply
        );
        instructions.push(mintToIx);

        logger.info(`📋 Will mint ${params.initialSupply.toString()} smallest units to ATA`);
      } catch (error) {
        logger.error(`❌ Failed to create initial supply instructions: ${error}`);
        throw error;
      }
    }

    // Build transaction
    const tb = new TransactionBuilder({ rpcUrl });
    logger.info('🔄 Building and simulating transaction...');

    await finalizeTransaction({
      txBuilder: tb,
      instructions,
      payer: params.authority,
      instructionName: 'spl-token.create_mint',
      command,
    });

    logger.info('✅ Transaction simulation completed');
  } catch (error) {
    logger.error('❌ Failed to create plain mint');
    logger.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    if (error instanceof Error && error.stack) {
      logger.error(`Stack trace: ${error.stack}`);
    }
    console.error('❌ Failed to create plain mint.');
    console.error('💡 Check your parameters and RPC connection.');
    process.exit(1);
  }
}

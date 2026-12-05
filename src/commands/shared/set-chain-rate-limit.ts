import type { TransactionOptions } from '../../types/index.js';
import { SetChainRateLimitArgsSchema } from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { createChildLogger, logger } from '../../utils/logger.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { getManager } from '../../sdk/manager.js';
import { buildWithFallback } from '../../sdk/fallback.js';
import { getProgramConfig, type ProgramName } from '../../types/program-registry.js';
import type { CommandContext, SetChainRateLimitOptions } from '../../types/command.js';
import { InstructionBuilder as BurnmintInstructionBuilder } from '../../programs/burnmint-token-pool/instructions.js';
import { InstructionBuilder as LockreleaseInstructionBuilder } from '../../programs/lockrelease-token-pool/instructions.js';

/** Map the CLI's flat rate-limit flags onto the SDK's discriminated-union RateLimitConfig. */
function toRateLimitConfig(
  enabled: boolean,
  capacity: bigint,
  rate: bigint
):
  | { enabled: true; capacity: bigint; rate: bigint }
  | { enabled: false; capacity?: bigint; rate?: bigint } {
  return enabled ? { enabled: true, capacity, rate } : { enabled: false };
}

/**
 * Shared set chain rate limit implementation
 */
export async function setChainRateLimit(
  options: SetChainRateLimitOptions,
  command: CommandContext,
  programType: ProgramName
): Promise<void> {
  const cmdLogger = createChildLogger(logger, {
    command: `${programType}.set-chain-rate-limit`,
  });

  try {
    // Get global options from parent command (handle both nested and top-level)
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};

    // Log command start with structured data
    cmdLogger.info(
      {
        programId: options.programId,
        mint: options.mint,
        authority: options.authority,
        remoteChainSelector: options.remoteChainSelector,
        inboundEnabled: options.inboundEnabled,
        inboundCapacity: options.inboundCapacity,
        inboundRate: options.inboundRate,
        outboundEnabled: options.outboundEnabled,
        outboundCapacity: options.outboundCapacity,
        outboundRate: options.outboundRate,
        globalOptions,
      },
      'Starting setChainRateLimit command'
    );

    // Parse and validate arguments - input as strings, schema will transform to PublicKey/numbers
    const args = {
      programId: options.programId,
      mint: options.mint,
      authority: options.authority,
      remoteChainSelector: options.remoteChainSelector,
      inboundEnabled: options.inboundEnabled,
      inboundCapacity: options.inboundCapacity,
      inboundRate: options.inboundRate,
      outboundEnabled: options.outboundEnabled,
      outboundCapacity: options.outboundCapacity,
      outboundRate: options.outboundRate,
      rpcUrl: globalOptions.resolvedRpcUrl!, // Resolved from --env or --rpc-url
    };

    const validation = validateArgs(SetChainRateLimitArgsSchema, args);
    if (!validation.success) {
      const errorMessage = `Invalid arguments: ${validation.errors.join(', ')}`;
      cmdLogger.error(errorMessage);
      console.error(`❌ ${errorMessage}`);
      console.error('💡 Expected format:');
      console.error('   • Program ID: Base58 public key (44 characters)');
      console.error('   • Mint: Base58 public key (44 characters)');
      console.error('   • Authority: Base58 public key (44 characters)');
      console.error('   • Remote Chain Selector: Number (u64)');
      console.error('   • Enabled flags: "true" or "false"');
      console.error('   • Capacity/Rate: Number (u64)');
      console.error('   • RPC URL: Valid HTTP/HTTPS URL');
      process.exit(1);
    }

    const validatedArgs = validation.data;

    // Since we verified rpcUrl exists in preAction hook, we can safely use it
    const rpcUrl = validatedArgs.rpcUrl || globalOptions.resolvedRpcUrl!;

    // Load IDL for the fallback path
    cmdLogger.debug('Loading IDL for fallback path');
    const programConfig = getProgramConfig(programType);
    if (!programConfig?.idl) {
      const errorMessage = `${programConfig.displayName} IDL not available`;
      cmdLogger.error(errorMessage);
      console.error(`❌ ${errorMessage}`);
      process.exit(1);
    }

    // Create transaction builder
    const transactionOptions: TransactionOptions = {
      rpcUrl,
    };

    const transactionBuilder = new TransactionBuilder(transactionOptions);

    // Show what we're about to do
    console.log('🔄 Generating setChainRateLimit transaction...');
    console.log(`   RPC URL: ${rpcUrl}`);
    console.log(`   Program ID: ${validatedArgs.programId.toString()}`);
    console.log(`   Mint: ${validatedArgs.mint.toString()}`);
    console.log(`   Authority: ${validatedArgs.authority.toString()}`);
    console.log(`   Remote Chain Selector: ${validatedArgs.remoteChainSelector}`);
    console.log(
      `   Inbound Rate Limit: ${validatedArgs.inboundEnabled ? 'enabled' : 'disabled'} (capacity: ${validatedArgs.inboundCapacity}, rate: ${validatedArgs.inboundRate})`
    );
    console.log(
      `   Outbound Rate Limit: ${validatedArgs.outboundEnabled ? 'enabled' : 'disabled'} (capacity: ${validatedArgs.outboundCapacity}, rate: ${validatedArgs.outboundRate})`
    );

    // Build through the SDK, falling back to the local manual builder when the pool state
    // is not readable on-chain (parity-tested to produce the same instruction).
    const manager = await getManager(rpcUrl);
    const instructions = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedSetChainRateLimit({
          payer: validatedArgs.authority.toBase58(),
          authority: validatedArgs.authority.toBase58(),
          tokenAddress: validatedArgs.mint.toBase58(),
          poolProgramAddress: validatedArgs.programId.toBase58(),
          remoteChainSelector: validatedArgs.remoteChainSelector,
          inbound: toRateLimitConfig(
            validatedArgs.inboundEnabled,
            validatedArgs.inboundCapacity,
            validatedArgs.inboundRate
          ),
          outbound: toRateLimitConfig(
            validatedArgs.outboundEnabled,
            validatedArgs.outboundCapacity,
            validatedArgs.outboundRate
          ),
        }),
      async () => {
        const instructionBuilder =
          programType === 'burnmint-token-pool'
            ? new BurnmintInstructionBuilder(validatedArgs.programId, programConfig.idl!)
            : new LockreleaseInstructionBuilder(validatedArgs.programId, programConfig.idl!);
        return [
          await instructionBuilder.setChainRateLimit(
            validatedArgs.mint,
            validatedArgs.authority,
            validatedArgs.remoteChainSelector,
            {
              enabled: validatedArgs.inboundEnabled,
              capacity: validatedArgs.inboundCapacity,
              rate: validatedArgs.inboundRate,
            },
            {
              enabled: validatedArgs.outboundEnabled,
              capacity: validatedArgs.outboundCapacity,
              rate: validatedArgs.outboundRate,
            }
          ),
        ];
      }
    );
    console.log('   ✅ Instruction built successfully');

    // Build the complete transaction (includes automatic simulation)
    console.log('🔄 Building and simulating transaction...');
    const transaction = await finalizeTransaction({
      txBuilder: transactionBuilder,
      instructions,
      payer: validatedArgs.authority,
      instructionName: 'setChainRateLimit',
      command,
    });
    console.log('   ✅ Transaction simulation completed');

    cmdLogger.info(
      {
        transactionSize: `${Math.floor(transaction.hex.length / 2)} bytes`,
        computeUnits: transaction.metadata.computeUnits,
      },
      'setChainRateLimit command completed successfully'
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: errorMessage }, 'setChainRateLimit command failed');
    if (error instanceof Error && error.stack) {
      cmdLogger.error({ stack: error.stack }, 'Stack trace');
    }

    // Provide helpful error messages for common issues
    if (errorMessage.includes('Non-base58 character')) {
      console.error('❌ Invalid Base58 public key format');
      console.error('💡 Expected format:');
      console.error('   • Program ID: Base58 public key (44 characters)');
      console.error('   • Mint: Base58 public key (44 characters)');
      console.error('   • Authority: Base58 public key (44 characters)');
      console.error('   Example: 11111111111111111111111111111112');
    } else if (errorMessage.includes('Invalid number')) {
      console.error('❌ Invalid number format');
      console.error('💡 Expected format:');
      console.error('   • Remote Chain Selector: Positive integer');
      console.error('   • Capacity/Rate: Positive integer');
      console.error('   Example: 1234567890');
    } else if (errorMessage.includes('Invalid boolean')) {
      console.error('❌ Invalid boolean format');
      console.error('💡 Expected format:');
      console.error('   • Enabled flags: "true" or "false"');
    } else {
      console.error(`❌ Error: ${errorMessage}`);
    }
    process.exit(1);
  }
}

import type { TransactionOptions } from '../../types/index.js';
import {
  InitChainConfigOverrideArgsSchema,
  SetChainConfigOverrideRateLimitArgsSchema,
  DeleteChainConfigOverrideArgsSchema,
} from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { createChildLogger, logger } from '../../utils/logger.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { getManager } from '../../sdk/manager.js';
import { buildWithFallback } from '../../sdk/fallback.js';
import { type ProgramName } from '../../types/program-registry.js';
import type {
  CommandContext,
  FastFinalityRateLimitOptions,
  DeleteFastFinalityRateLimitOptions,
} from '../../types/command.js';
import {
  buildInitChainConfigOverride,
  buildSetChainConfigOverrideRateLimit,
  buildDeleteChainConfigOverride,
} from '../../programs/shared/chain-config-v2.js';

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
 * Shared init fast-finality-rate-limit implementation: creates the lane's FTF
 * `ChainConfigOverride` PDA with separate rate-limit buckets for faster-than-finality transfers.
 * Without an override, FTF transfers use the standard rate limits.
 */
export async function initFastFinalityRateLimit(
  options: FastFinalityRateLimitOptions,
  command: CommandContext,
  programType: ProgramName
): Promise<void> {
  const cmdLogger = createChildLogger(logger, {
    command: `${programType}.init-fast-finality-rate-limit`,
  });

  try {
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};
    const args = { ...options, rpcUrl: globalOptions.resolvedRpcUrl! };

    const validation = validateArgs(InitChainConfigOverrideArgsSchema, args);
    if (!validation.success) {
      console.error(`❌ Invalid arguments: ${validation.errors.join(', ')}`);
      process.exit(1);
    }
    const v = validation.data;
    const rpcUrl = v.rpcUrl || globalOptions.resolvedRpcUrl!;

    const transactionBuilder = new TransactionBuilder({ rpcUrl } satisfies TransactionOptions);

    console.log('🔄 Generating init_chain_config_override (FTF rate limits) transaction...');
    console.log(`   RPC URL: ${rpcUrl}`);
    console.log(`   Program ID: ${v.programId.toString()}`);
    console.log(`   Mint: ${v.mint.toString()}`);
    console.log(`   Authority: ${v.authority.toString()}`);
    console.log(`   Remote Chain Selector: ${v.remoteChainSelector}`);
    console.log(
      `   Inbound FTF: ${v.inboundEnabled ? 'enabled' : 'disabled'} (capacity: ${v.inboundCapacity}, rate: ${v.inboundRate})`
    );
    console.log(
      `   Outbound FTF: ${v.outboundEnabled ? 'enabled' : 'disabled'} (capacity: ${v.outboundCapacity}, rate: ${v.outboundRate})`
    );

    const manager = await getManager(rpcUrl);
    const instructions = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedInitFastFinalityRateLimit({
          payer: v.authority.toBase58(),
          authority: v.authority.toBase58(),
          tokenAddress: v.mint.toBase58(),
          poolProgramAddress: v.programId.toBase58(),
          remoteChainSelector: v.remoteChainSelector,
          inbound: toRateLimitConfig(v.inboundEnabled, v.inboundCapacity, v.inboundRate),
          outbound: toRateLimitConfig(v.outboundEnabled, v.outboundCapacity, v.outboundRate),
        }),
      async () => [
        await buildInitChainConfigOverride(v.programId, v.authority, {
          remoteChainSelector: v.remoteChainSelector,
          mint: v.mint,
          inbound: { enabled: v.inboundEnabled, capacity: v.inboundCapacity, rate: v.inboundRate },
          outbound: {
            enabled: v.outboundEnabled,
            capacity: v.outboundCapacity,
            rate: v.outboundRate,
          },
        }),
      ]
    );
    console.log('   ✅ Instruction built successfully');

    console.log('🔄 Building and simulating transaction...');
    const transaction = await finalizeTransaction({
      txBuilder: transactionBuilder,
      instructions,
      payer: v.authority,
      instructionName: 'initChainConfigOverride',
      command,
    });
    console.log('   ✅ Transaction simulation completed');

    cmdLogger.info(
      { transactionSize: `${Math.floor(transaction.hex.length / 2)} bytes` },
      'init-fast-finality-rate-limit command completed successfully'
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: errorMessage }, 'init-fast-finality-rate-limit failed');
    console.error(`❌ Error: ${errorMessage}`);
    process.exit(1);
  }
}

/**
 * Shared set fast-finality-rate-limit implementation: updates an existing FTF override's rate
 * limits. Callable by the pool owner or the rate-limit admin.
 */
export async function setFastFinalityRateLimit(
  options: FastFinalityRateLimitOptions,
  command: CommandContext,
  programType: ProgramName
): Promise<void> {
  const cmdLogger = createChildLogger(logger, {
    command: `${programType}.set-fast-finality-rate-limit`,
  });

  try {
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};
    const args = { ...options, rpcUrl: globalOptions.resolvedRpcUrl! };

    const validation = validateArgs(SetChainConfigOverrideRateLimitArgsSchema, args);
    if (!validation.success) {
      console.error(`❌ Invalid arguments: ${validation.errors.join(', ')}`);
      process.exit(1);
    }
    const v = validation.data;
    const rpcUrl = v.rpcUrl || globalOptions.resolvedRpcUrl!;

    const transactionBuilder = new TransactionBuilder({ rpcUrl } satisfies TransactionOptions);

    console.log(
      '🔄 Generating set_chain_config_override_rate_limit (FTF rate limits) transaction...'
    );
    console.log(`   RPC URL: ${rpcUrl}`);
    console.log(`   Program ID: ${v.programId.toString()}`);
    console.log(`   Mint: ${v.mint.toString()}`);
    console.log(`   Authority: ${v.authority.toString()}`);
    console.log(`   Remote Chain Selector: ${v.remoteChainSelector}`);
    console.log(
      `   Inbound FTF: ${v.inboundEnabled ? 'enabled' : 'disabled'} (capacity: ${v.inboundCapacity}, rate: ${v.inboundRate})`
    );
    console.log(
      `   Outbound FTF: ${v.outboundEnabled ? 'enabled' : 'disabled'} (capacity: ${v.outboundCapacity}, rate: ${v.outboundRate})`
    );

    const manager = await getManager(rpcUrl);
    const instructions = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedSetFastFinalityRateLimit({
          payer: v.authority.toBase58(),
          authority: v.authority.toBase58(),
          tokenAddress: v.mint.toBase58(),
          poolProgramAddress: v.programId.toBase58(),
          remoteChainSelector: v.remoteChainSelector,
          inbound: toRateLimitConfig(v.inboundEnabled, v.inboundCapacity, v.inboundRate),
          outbound: toRateLimitConfig(v.outboundEnabled, v.outboundCapacity, v.outboundRate),
        }),
      async () => [
        await buildSetChainConfigOverrideRateLimit(v.programId, v.authority, {
          remoteChainSelector: v.remoteChainSelector,
          mint: v.mint,
          inbound: { enabled: v.inboundEnabled, capacity: v.inboundCapacity, rate: v.inboundRate },
          outbound: {
            enabled: v.outboundEnabled,
            capacity: v.outboundCapacity,
            rate: v.outboundRate,
          },
        }),
      ]
    );
    console.log('   ✅ Instruction built successfully');

    console.log('🔄 Building and simulating transaction...');
    const transaction = await finalizeTransaction({
      txBuilder: transactionBuilder,
      instructions,
      payer: v.authority,
      instructionName: 'setChainConfigOverrideRateLimit',
      command,
    });
    console.log('   ✅ Transaction simulation completed');

    cmdLogger.info(
      { transactionSize: `${Math.floor(transaction.hex.length / 2)} bytes` },
      'set-fast-finality-rate-limit command completed successfully'
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: errorMessage }, 'set-fast-finality-rate-limit failed');
    console.error(`❌ Error: ${errorMessage}`);
    process.exit(1);
  }
}

/**
 * Shared delete fast-finality-rate-limit implementation: closes the lane's FTF override PDA,
 * refunding its rent to the authority. FTF transfers fall back to the standard rate limits.
 */
export async function deleteFastFinalityRateLimit(
  options: DeleteFastFinalityRateLimitOptions,
  command: CommandContext,
  programType: ProgramName
): Promise<void> {
  const cmdLogger = createChildLogger(logger, {
    command: `${programType}.delete-fast-finality-rate-limit`,
  });

  try {
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};
    const args = { ...options, rpcUrl: globalOptions.resolvedRpcUrl! };

    const validation = validateArgs(DeleteChainConfigOverrideArgsSchema, args);
    if (!validation.success) {
      console.error(`❌ Invalid arguments: ${validation.errors.join(', ')}`);
      process.exit(1);
    }
    const v = validation.data;
    const rpcUrl = v.rpcUrl || globalOptions.resolvedRpcUrl!;

    const transactionBuilder = new TransactionBuilder({ rpcUrl } satisfies TransactionOptions);

    console.log('🔄 Generating delete_chain_config_override (FTF rate limits) transaction...');
    console.log(`   RPC URL: ${rpcUrl}`);
    console.log(`   Program ID: ${v.programId.toString()}`);
    console.log(`   Mint: ${v.mint.toString()}`);
    console.log(`   Authority: ${v.authority.toString()}`);
    console.log(`   Remote Chain Selector: ${v.remoteChainSelector}`);

    const manager = await getManager(rpcUrl);
    const instructions = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedDeleteFastFinalityRateLimit({
          payer: v.authority.toBase58(),
          authority: v.authority.toBase58(),
          tokenAddress: v.mint.toBase58(),
          poolProgramAddress: v.programId.toBase58(),
          remoteChainSelector: v.remoteChainSelector,
        }),
      async () => [
        await buildDeleteChainConfigOverride(
          v.programId,
          v.authority,
          v.remoteChainSelector,
          v.mint
        ),
      ]
    );
    console.log('   ✅ Instruction built successfully');

    console.log('🔄 Building and simulating transaction...');
    const transaction = await finalizeTransaction({
      txBuilder: transactionBuilder,
      instructions,
      payer: v.authority,
      instructionName: 'deleteChainConfigOverride',
      command,
    });
    console.log('   ✅ Transaction simulation completed');

    cmdLogger.info(
      { transactionSize: `${Math.floor(transaction.hex.length / 2)} bytes` },
      'delete-fast-finality-rate-limit command completed successfully'
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: errorMessage }, 'delete-fast-finality-rate-limit failed');
    console.error(`❌ Error: ${errorMessage}`);
    process.exit(1);
  }
}

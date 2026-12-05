import type { TransactionOptions } from '../../types/index.js';
import { InitChainConfigV2ArgsSchema } from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { createChildLogger, logger } from '../../utils/logger.js';
import { finalizeTransaction } from '../../utils/finalize-transaction.js';
import { TransactionBuilder } from '../../core/transaction-builder.js';
import { getManager } from '../../sdk/manager.js';
import { buildWithFallback } from '../../sdk/fallback.js';
import { type ProgramName } from '../../types/program-registry.js';
import type { CommandContext, ChainConfigV2Options } from '../../types/command.js';
import { buildInitChainConfigV2 } from '../../programs/shared/chain-config-v2.js';
import { detectTokenProgramId } from '../../utils/token.js';
import { createConnection } from '../../utils/connection.js';

/**
 * Assemble the SDK's ChainConfigV2 params from the CLI's section flags.
 *
 * Each section is opt-in: when none of its flags are present it is omitted, so the SDK applies
 * its defaults on init (full finality only, no fees, no CCVs) and keeps the lane's current
 * value on edit. A present section is passed in full — the SDK validates it exactly as the
 * pool program does.
 */
export function toChainConfigV2Params(args: (typeof InitChainConfigV2ArgsSchema)['_output']): {
  allowedFinality?: { finalityDepth: number; finalitySafe?: boolean };
  tokenTransferFeeConfig?: {
    destGasOverhead: number;
    destBytesOverhead: number;
    finalityFeeUSDCents: number;
    fastFinalityFeeUSDCents: number;
    finalityTransferFeeBps: number;
    fastFinalityTransferFeeBps: number;
    isEnabled: boolean;
  };
  ccvConfig?: {
    outboundCCVs?: string[];
    thresholdOutboundCCVs?: string[];
    inboundCCVs?: string[];
    thresholdInboundCCVs?: string[];
    thresholdAmount?: bigint;
  };
} {
  const params: ReturnType<typeof toChainConfigV2Params> = {};

  if (args.blockDepth !== undefined || args.allowSafe !== undefined) {
    params.allowedFinality = {
      finalityDepth: args.blockDepth ?? 0,
      ...(args.allowSafe !== undefined ? { finalitySafe: args.allowSafe } : {}),
    };
  }

  const anyFeeFlag =
    args.feeEnabled !== undefined ||
    args.destGasOverhead !== undefined ||
    args.destBytesOverhead !== undefined ||
    args.finalityFeeUsdCents !== undefined ||
    args.fastFinalityFeeUsdCents !== undefined ||
    args.finalityBpsFee !== undefined ||
    args.fastFinalityBpsFee !== undefined;
  if (anyFeeFlag) {
    if (args.feeEnabled === undefined) {
      throw new Error(
        '--fee-enabled is required when any fee flag is set (pass "false" for a disabled config)'
      );
    }
    if (args.feeEnabled) {
      const required = [
        ['--dest-gas-overhead', args.destGasOverhead],
        ['--dest-bytes-overhead', args.destBytesOverhead],
        ['--finality-fee-usd-cents', args.finalityFeeUsdCents],
        ['--fast-finality-fee-usd-cents', args.fastFinalityFeeUsdCents],
        ['--finality-bps-fee', args.finalityBpsFee],
        ['--fast-finality-bps-fee', args.fastFinalityBpsFee],
      ] as const;
      const missing = required.filter(([, v]) => v === undefined).map(([flag]) => flag);
      if (missing.length) {
        throw new Error(
          `An enabled fee config requires all fee flags: missing ${missing.join(', ')}`
        );
      }
    }
    params.tokenTransferFeeConfig = {
      destGasOverhead: args.destGasOverhead ?? 0,
      destBytesOverhead: args.destBytesOverhead ?? 0,
      finalityFeeUSDCents: args.finalityFeeUsdCents ?? 0,
      fastFinalityFeeUSDCents: args.fastFinalityFeeUsdCents ?? 0,
      finalityTransferFeeBps: args.finalityBpsFee ?? 0,
      fastFinalityTransferFeeBps: args.fastFinalityBpsFee ?? 0,
      isEnabled: args.feeEnabled,
    };
  }

  const anyCcvFlag =
    args.outboundCcvs !== undefined ||
    args.thresholdOutboundCcvs !== undefined ||
    args.inboundCcvs !== undefined ||
    args.thresholdInboundCcvs !== undefined ||
    args.ccvThresholdAmount !== undefined;
  if (anyCcvFlag) {
    params.ccvConfig = {
      ...(args.outboundCcvs !== undefined
        ? { outboundCCVs: args.outboundCcvs.map(k => k.toBase58()) }
        : {}),
      ...(args.thresholdOutboundCcvs !== undefined
        ? { thresholdOutboundCCVs: args.thresholdOutboundCcvs.map(k => k.toBase58()) }
        : {}),
      ...(args.inboundCcvs !== undefined
        ? { inboundCCVs: args.inboundCcvs.map(k => k.toBase58()) }
        : {}),
      ...(args.thresholdInboundCcvs !== undefined
        ? { thresholdInboundCCVs: args.thresholdInboundCcvs.map(k => k.toBase58()) }
        : {}),
      ...(args.ccvThresholdAmount !== undefined
        ? { thresholdAmount: args.ccvThresholdAmount }
        : {}),
    };
  }

  return params;
}

/** Map the CLI's section flags onto the local encoder's full param shape (fallback path). */
export function toLocalParams(
  args: (typeof InitChainConfigV2ArgsSchema)['_output'],
  sdkParams: ReturnType<typeof toChainConfigV2Params>
) {
  const finality = sdkParams.allowedFinality ?? { finalityDepth: 0, finalitySafe: false };
  const fee = sdkParams.tokenTransferFeeConfig;
  const ccv = sdkParams.ccvConfig;
  return {
    allowedFinalityConfig: {
      flags: finality.finalitySafe ? 1 : 0,
      blockDepth: finality.finalityDepth,
    },
    tokenTransferFeeConfig: {
      destGasOverhead: fee?.destGasOverhead ?? 0,
      destBytesOverhead: fee?.destBytesOverhead ?? 0,
      finalityFee: fee?.finalityFeeUSDCents ?? 0,
      fastFinalityFee: fee?.fastFinalityFeeUSDCents ?? 0,
      finalityBpsFee: fee?.finalityTransferFeeBps ?? 0,
      fastFinalityBpsFee: fee?.fastFinalityTransferFeeBps ?? 0,
      isEnabled: fee?.isEnabled ?? false,
    },
    ccvConfig: {
      thresholdAmount: ccv?.thresholdAmount ?? 0n,
      outboundCcvs: args.outboundCcvs ?? [],
      thresholdOutboundCcvs: args.thresholdOutboundCcvs ?? [],
      inboundCcvs: args.inboundCcvs ?? [],
      thresholdInboundCcvs: args.thresholdInboundCcvs ?? [],
    },
  };
}

/**
 * Shared init chain config v2 implementation: creates a lane's `ChainConfigV2` (allowed
 * finality, token transfer fees, CCVs) plus the fee vault ATA for the pool's own mint.
 */
export async function initChainConfigV2(
  options: ChainConfigV2Options,
  command: CommandContext,
  programType: ProgramName
): Promise<void> {
  const cmdLogger = createChildLogger(logger, {
    command: `${programType}.init-chain-config-v2`,
  });

  try {
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};

    const args = {
      ...options,
      rpcUrl: globalOptions.resolvedRpcUrl!,
    };

    const validation = validateArgs(InitChainConfigV2ArgsSchema, args);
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

    console.log('🔄 Generating init_chain_config_v2 transaction...');
    console.log(`   RPC URL: ${rpcUrl}`);
    console.log(`   Program ID: ${validatedArgs.programId.toString()}`);
    console.log(`   Mint: ${validatedArgs.mint.toString()}`);
    console.log(`   Authority: ${validatedArgs.authority.toString()}`);
    console.log(`   Remote Chain Selector: ${validatedArgs.remoteChainSelector}`);
    if (sdkParams.allowedFinality) {
      console.log(
        `   Allowed Finality: depth ${sdkParams.allowedFinality.finalityDepth}${sdkParams.allowedFinality.finalitySafe ? ' + safe head' : ''}`
      );
    } else {
      console.log('   Allowed Finality: (default — full finality only)');
    }
    if (sdkParams.tokenTransferFeeConfig) {
      console.log(
        `   Transfer Fees: ${sdkParams.tokenTransferFeeConfig.isEnabled ? 'enabled' : 'disabled'}`
      );
    } else {
      console.log('   Transfer Fees: (default — none)');
    }
    if (sdkParams.ccvConfig) {
      console.log('   CCV Config: provided');
    } else {
      console.log('   CCV Config: (default — none)');
    }

    // Build through the SDK, falling back to the local manual builder when the pool state is
    // not readable on-chain (parity-tested to produce the same instruction).
    const manager = await getManager(rpcUrl);
    const instructions = await buildWithFallback(
      manager,
      m =>
        m.generateUnsignedInitChainConfigV2({
          payer: validatedArgs.authority.toBase58(),
          authority: validatedArgs.authority.toBase58(),
          tokenAddress: validatedArgs.mint.toBase58(),
          poolProgramAddress: validatedArgs.programId.toBase58(),
          remoteChainSelector: validatedArgs.remoteChainSelector,
          ...sdkParams,
        }),
      async () => {
        const tokenProgram = await detectTokenProgramId(
          createConnection(rpcUrl),
          validatedArgs.mint
        );
        return [
          await buildInitChainConfigV2(
            validatedArgs.programId,
            validatedArgs.authority,
            {
              mint: validatedArgs.mint,
              remoteChainSelector: validatedArgs.remoteChainSelector,
              ...toLocalParams(validatedArgs, sdkParams),
            },
            tokenProgram
          ),
        ];
      }
    );
    console.log('   ✅ Instruction built successfully');

    console.log('🔄 Building and simulating transaction...');
    const transaction = await finalizeTransaction({
      txBuilder: transactionBuilder,
      instructions,
      payer: validatedArgs.authority,
      instructionName: 'initChainConfigV2',
      command,
    });
    console.log('   ✅ Transaction simulation completed');

    cmdLogger.info(
      {
        transactionSize: `${Math.floor(transaction.hex.length / 2)} bytes`,
        computeUnits: transaction.metadata.computeUnits,
      },
      'initChainConfigV2 command completed successfully'
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: errorMessage }, 'initChainConfigV2 command failed');
    console.error(`❌ Error: ${errorMessage}`);
    process.exit(1);
  }
}

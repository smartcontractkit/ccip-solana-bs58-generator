import { GetChainConfigV2ArgsSchema } from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { createChildLogger, logger } from '../../utils/logger.js';
import { emitJson, stateEnvelope, toJsonSafe } from '../../utils/json-output.js';
import { createConnection } from '../../utils/connection.js';
import { type ProgramName } from '../../types/program-registry.js';
import type { CommandContext, GetChainConfigV2Options } from '../../types/command.js';
import {
  decodeChainConfigV2Account,
  decodeChainConfigOverrideAccount,
  type ChainConfigV2Account,
  type ChainConfigOverrideAccount,
} from '../../sdk/reads.js';
import {
  deriveChainConfigV2Pda,
  deriveChainConfigOverridePda,
} from '../../programs/shared/chain-config-v2.js';

/**
 * Shared get chain config v2 implementation: reads a lane's `ChainConfigV2` (allowed finality,
 * token transfer fees, CCV lists) and, when present, its FTF `ChainConfigOverride` rate limits.
 *
 * A lane without a `ChainConfigV2` is not an error: the pool then allows full finality only,
 * charges no pool fees, and requires no CCVs of its own on that lane. The same is reported for
 * a missing FTF override (FTF transfers then use the standard rate limits).
 */
export async function getChainConfigV2(
  options: GetChainConfigV2Options,
  command: CommandContext,
  programType: ProgramName
): Promise<void> {
  const cmdLogger = createChildLogger(logger, {
    command: `${programType}.get-chain-config-v2`,
  });

  try {
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};

    const parsed = validateArgs(GetChainConfigV2ArgsSchema, {
      programId: options.programId,
      mint: options.mint,
      remoteChainSelector: options.remoteChainSelector,
      rpcUrl: globalOptions.resolvedRpcUrl!,
    });

    if (!parsed.success) {
      console.error(`❌ Invalid arguments: ${parsed.errors.join(', ')}`);
      process.exit(1);
    }

    const { programId, mint, remoteChainSelector, rpcUrl } = parsed.data;

    const [chainConfigV2Pda] = deriveChainConfigV2Pda(programId, mint, remoteChainSelector);
    const [overridePda] = deriveChainConfigOverridePda(programId, mint, remoteChainSelector);

    console.log('🔍 Reading CCIP 2.0 chain configuration...');
    console.log(`   RPC URL: ${rpcUrl}`);
    console.log(`   Program ID: ${programId.toString()}`);
    console.log(`   Mint: ${mint.toString()}`);
    console.log(`   Remote Chain Selector: ${remoteChainSelector.toString()}`);
    console.log(`   Chain Config V2 PDA: ${chainConfigV2Pda.toString()}`);
    console.log(`   FTF Override PDA: ${overridePda.toString()}`);

    const connection = createConnection(rpcUrl as string);
    const [configAccount, overrideAccount] = await connection.getMultipleAccountsInfo([
      chainConfigV2Pda,
      overridePda,
    ]);

    // A PDA owned by anything but the pool program is an uninitialized config.
    const configOwned = configAccount && configAccount.owner.equals(programId);
    const overrideOwned = overrideAccount && overrideAccount.owner.equals(programId);

    let chainConfigV2: ChainConfigV2Account | null = null;
    if (configOwned) {
      try {
        chainConfigV2 = decodeChainConfigV2Account(configAccount!.data);
      } catch (error) {
        cmdLogger.warn(
          { reason: error instanceof Error ? error.message : String(error) },
          'ChainConfigV2 decode failed'
        );
        console.error('❌ Chain config V2 account exists but could not be decoded');
        process.exit(1);
      }
    }

    let ftfOverride: ChainConfigOverrideAccount | null = null;
    if (overrideOwned) {
      try {
        ftfOverride = decodeChainConfigOverrideAccount(overrideAccount!.data);
      } catch (error) {
        cmdLogger.warn(
          { reason: error instanceof Error ? error.message : String(error) },
          'ChainConfigOverride decode failed'
        );
        console.error('❌ FTF override account exists but could not be decoded');
        process.exit(1);
      }
    }

    console.log('');
    if (chainConfigV2) {
      console.log('✅ Chain config V2 found');
    } else {
      console.log(
        'ℹ️  No ChainConfigV2 on this lane (defaults: full finality only, no fees, no pool CCVs)'
      );
    }
    if (ftfOverride) {
      console.log('✅ FTF rate-limit override found');
    } else {
      console.log('ℹ️  No FTF override (FTF transfers use the standard rate limits)');
    }
    console.log('');

    if (globalOptions.json) {
      emitJson(
        stateEnvelope({
          kind: 'chain-config-v2',
          globalOptions,
          data: {
            programType,
            programId: programId.toString(),
            chainConfigV2Pda: chainConfigV2Pda.toString(),
            ftfOverridePda: overridePda.toString(),
            remoteChainSelector: remoteChainSelector.toString(),
            chainConfigV2: chainConfigV2 ? toJsonSafe(chainConfigV2) : null,
            ftfOverride: ftfOverride ? toJsonSafe(ftfOverride) : null,
          },
        })
      );
    } else {
      displayChainConfigV2(chainConfigV2, ftfOverride, programType, remoteChainSelector);
    }

    cmdLogger.info('getChainConfigV2 command completed successfully');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: message }, 'getChainConfigV2 failed');
    console.error(`❌ ${message}`);
    process.exit(1);
  }
}

/** Render the finality flags the way the docs describe them. */
function describeFinality(flags: number, blockDepth: number): string {
  if (flags === 0 && blockDepth === 0) return 'WAIT_FOR_FINALITY (full finality only)';
  const parts: string[] = [];
  if (blockDepth > 0) parts.push(`block depth ${blockDepth}`);
  if (flags & 1) parts.push('safe head');
  return `FTF allowed: ${parts.join(' + ')}`;
}

function displayChainConfigV2(
  config: ChainConfigV2Account | null,
  ftf: ChainConfigOverrideAccount | null,
  programType: ProgramName,
  remoteChainSelector: bigint
): void {
  console.log('📊 CCIP 2.0 Chain Configuration');
  console.log('');
  console.log(
    `  Program Type:         ${programType === 'burnmint-token-pool' ? 'Burnmint Token Pool' : 'Lockrelease Token Pool'}`
  );
  console.log(`  Remote Chain Selector: ${remoteChainSelector.toString()}`);
  console.log('');

  if (!config) {
    console.log('  (no ChainConfigV2 — the lane runs on defaults)');
    console.log('     Allowed Finality:  WAIT_FOR_FINALITY (full finality only)');
    console.log('     Transfer Fees:     disabled');
    console.log('     Pool CCVs:         none');
  } else {
    console.log('  Allowed Finality (outbound policy):');
    console.log(
      `     ${describeFinality(config.allowedFinalityConfig.flags, config.allowedFinalityConfig.blockDepth)}`
    );
    console.log('');
    console.log('  Token Transfer Fees:');
    const fee = config.tokenTransferFeeConfig;
    if (fee.isEnabled) {
      console.log(`     Enabled:            true`);
      console.log(`     Dest Gas Overhead:  ${fee.destGasOverhead}`);
      console.log(`     Dest Bytes Overhead: ${fee.destBytesOverhead}`);
      console.log(
        `     Finality Fee:       $${(fee.finalityFee / 100).toFixed(2)} (${fee.finalityFee} cents)`
      );
      console.log(
        `     Fast Finality Fee:  $${(fee.fastFinalityFee / 100).toFixed(2)} (${fee.fastFinalityFee} cents)`
      );
      console.log(`     Finality BPS Fee:   ${fee.finalityBpsFee} bps (deducted from transfer)`);
      console.log(
        `     Fast FTF BPS Fee:   ${fee.fastFinalityBpsFee} bps (deducted from transfer)`
      );
    } else {
      console.log('     Enabled:            false');
    }
    console.log('');
    console.log("  Pool CCVs (required on top of the lane's):");
    const ccv = config.ccvConfig;
    const list = (label: string, items: string[]) => {
      if (items.length === 0) {
        console.log(`     ${label}: none`);
      } else {
        console.log(`     ${label}:`);
        items.forEach((addr, i) => console.log(`       ${i + 1}. ${addr}`));
      }
    };
    list('Outbound', ccv.outboundCcvs);
    list('Threshold Outbound', ccv.thresholdOutboundCcvs);
    list('Inbound', ccv.inboundCcvs);
    list('Threshold Inbound', ccv.thresholdInboundCcvs);
    console.log(
      `     Threshold Amount:   ${ccv.thresholdAmount.toString()} (0 disables the threshold lists)`
    );
  }

  console.log('');
  console.log('  FTF Rate-Limit Override:');
  if (!ftf) {
    console.log('     (none — FTF transfers use the standard rate limits)');
  } else {
    const bucket = (
      label: string,
      b: { config: { enabled: boolean; capacity: bigint; rate: bigint }; tokens: bigint }
    ) => {
      if (!b.config.enabled) {
        console.log(`     ${label}: disabled`);
      } else {
        console.log(
          `     ${label}: enabled (capacity: ${b.config.capacity}, rate: ${b.config.rate}/s, tokens: ${b.tokens})`
        );
      }
    };
    bucket('Inbound', ftf.inboundRateLimit);
    bucket('Outbound', ftf.outboundRateLimit);
  }
  console.log('');
}

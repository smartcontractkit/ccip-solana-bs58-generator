import { PublicKey } from '@solana/web3.js';
import { createConnection } from './../../utils/connection.js';
import { GetStateArgsSchema } from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { createChildLogger, logger } from '../../utils/logger.js';
import { emitJson, keyOrNull, stateEnvelope } from '../../utils/json-output.js';
import { getManager } from '../../sdk/manager.js';
import { isPoolStateNotFound } from '../../sdk/fallback.js';
import { type ProgramName } from '../../types/program-registry.js';
import type { CommandContext, GetStateOptions } from '../../types/command.js';
import { AccountDerivation as BurnmintDerivation } from '../../programs/burnmint-token-pool/accounts.js';
import { AccountDerivation as LockreleaseDerivation } from '../../programs/lockrelease-token-pool/accounts.js';
import { deserializePoolState } from '../../programs/shared/pool-state.js';

/**
 * Shared get state implementation for reading on-chain state accounts
 */
export async function getState(
  options: GetStateOptions,
  command: CommandContext,
  programType: ProgramName
): Promise<void> {
  const cmdLogger = createChildLogger(logger, { command: `${programType}.get-state` });

  try {
    // Get global options
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};

    // Validate arguments
    const parsed = validateArgs(GetStateArgsSchema, {
      programId: options.programId,
      mint: options.mint,
      rpcUrl: globalOptions.resolvedRpcUrl!,
    });

    if (!parsed.success) {
      console.error(`❌ Invalid arguments: ${parsed.errors.join(', ')}`);
      console.error('💡 Expected format:');
      console.error('   • Program ID: Base58 public key (44 characters)');
      console.error('   • Mint: Base58 public key (44 characters)');
      console.error('   • RPC URL: Valid HTTP/HTTPS URL');
      process.exit(1);
    }

    const { programId, mint, rpcUrl } = parsed.data;

    // Derive state PDA based on program type (kept for the display and envelope)
    let statePda: PublicKey;
    if (programType === 'burnmint-token-pool') {
      [statePda] = BurnmintDerivation.deriveStatePda(programId, mint);
    } else if (programType === 'lockrelease-token-pool') {
      [statePda] = LockreleaseDerivation.deriveStatePda(programId, mint);
    } else {
      throw new Error(`Unsupported program type: ${programType}`);
    }

    cmdLogger.debug(
      {
        programId: programId.toString(),
        mint: mint.toString(),
        statePda: statePda.toString(),
      },
      'Fetching state account'
    );

    console.log('🔍 Reading token pool state...');
    console.log(`   RPC URL: ${rpcUrl}`);
    console.log(`   Program ID: ${programId.toString()}`);
    console.log(`   Mint: ${mint.toString()}`);
    console.log(`   State PDA: ${statePda.toString()}`);

    // Read through the SDK's getTokenPoolState, which resolves the pool program and decodes the
    // state with its IDL coder; fall back to the local manual deserializer when the SDK cannot
    // resolve the program (custom pool program the SDK's resolver rejects).
    const readState = async (): Promise<StringPoolState> => {
      const manager = await getManager(rpcUrl as string);
      try {
        return await manager.getTokenPoolState({
          tokenAddress: mint.toBase58(),
          poolProgramAddress: programId.toBase58(),
        });
      } catch (error) {
        if (!isPoolStateNotFound(error)) throw error;
        logger.warn(
          { reason: 'pool state not resolvable through the SDK; decoding locally' },
          'SDK pool resolution unavailable, using local deserializer fallback'
        );
        const connection = createConnection(rpcUrl as string);
        const accountInfo = await connection.getAccountInfo(statePda);
        if (!accountInfo) {
          console.error('❌ State account not found');
          console.error('💡 This pool may not be initialized yet.');
          console.error('💡 Run the initialize-pool instruction first.');
          cmdLogger.error({ statePda: statePda.toString() }, 'State account does not exist');
          process.exit(1);
        }
        const local = deserializePoolState(accountInfo.data);
        // Map the local PublicKey-typed shape onto the SDK's string-typed shape.
        return {
          stateAddress: statePda.toBase58(),
          programId: programId.toBase58(),
          version: local.version,
          config: {
            tokenProgram: local.config.tokenProgram.toBase58(),
            mint: local.config.mint.toBase58(),
            decimals: local.config.decimals,
            poolSigner: local.config.poolSigner.toBase58(),
            poolTokenAccount: local.config.poolTokenAccount.toBase58(),
            owner: local.config.owner.toBase58(),
            proposedOwner: local.config.proposedOwner.toBase58(),
            rateLimitAdmin: local.config.rateLimitAdmin.toBase58(),
            routerOnrampAuthority: local.config.routerOnrampAuthority.toBase58(),
            router: local.config.router.toBase58(),
            listEnabled: local.config.listEnabled,
            allowList: local.config.allowList.map(a => a.toBase58()),
            rmnRemote: local.config.rmnRemote.toBase58(),
            ...(local.config.rebalancer ? { rebalancer: local.config.rebalancer.toBase58() } : {}),
            ...(local.config.canAcceptLiquidity !== undefined
              ? { canAcceptLiquidity: local.config.canAcceptLiquidity }
              : {}),
          },
        };
      }
    };
    const state = await readState();

    cmdLogger.debug({ state }, 'State account decoded successfully');

    console.log('✅ State account found');
    console.log('');

    if (globalOptions.json) {
      const jsonState = {
        ...state,
        config: {
          ...state.config,
          // On chain "unset" is the all-zero key; keyOrNull normalises it to null, as elsewhere.
          proposedOwner: keyOrNull(state.config.proposedOwner),
          ...('rebalancer' in state.config
            ? { rebalancer: keyOrNull(state.config.rebalancer) }
            : {}),
        },
      };
      emitJson(
        stateEnvelope({
          kind: 'pool-state',
          globalOptions,
          data: {
            programType,
            programId: programId.toString(),
            mint: mint.toString(),
            statePda: statePda.toString(),
            state: jsonState,
          },
        })
      );
    } else {
      displayStateAccount(state, programType, programId, statePda);
    }

    cmdLogger.info('getState command completed successfully');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: message }, 'getState failed');

    if (error instanceof Error && error.stack) {
      cmdLogger.error({ stack: error.stack }, 'Stack trace');
    }

    // Provide helpful error messages
    if (message.includes('Non-base58 character')) {
      console.error('❌ Invalid Base58 public key format');
      console.error('💡 Expected format:');
      console.error('   • Program ID: Base58 public key (44 characters)');
      console.error('   • Mint: Base58 public key (44 characters)');
      console.error('   Example: 11111111111111111111111111111112');
    } else if (message.includes('Invalid URL')) {
      console.error('❌ Invalid RPC URL');
      console.error('💡 Use --env devnet or --rpc-url "https://api.devnet.solana.com"');
    } else {
      console.error(`❌ ${message}`);
    }
    process.exit(1);
  }
}

/**
 * Display state account in a user-friendly format
 */
/** String-typed pool state, as returned by the SDK's getTokenPoolState (and the local fallback). */
type StringPoolState = {
  stateAddress: string;
  programId: string;
  version: number;
  config: {
    tokenProgram: string;
    mint: string;
    decimals: number;
    poolSigner: string;
    poolTokenAccount: string;
    owner: string;
    proposedOwner: string;
    rateLimitAdmin: string;
    routerOnrampAuthority: string;
    router: string;
    listEnabled: boolean;
    allowList: string[];
    rmnRemote: string;
    rebalancer?: string;
    canAcceptLiquidity?: boolean;
  };
};

function displayStateAccount(
  state: StringPoolState,
  programType: ProgramName,
  programId: PublicKey,
  statePda: PublicKey
): void {
  const config = state.config;
  const isLockrelease = programType === 'lockrelease-token-pool';

  console.log('📊 Token Pool State Account');
  console.log('');

  // Program Information
  console.log('Program Information:');
  console.log(
    `  Program Type:         ${programType === 'burnmint-token-pool' ? 'Burnmint Token Pool' : 'Lockrelease Token Pool'}`
  );
  console.log(`  Program ID:           ${programId.toString()}`);
  console.log(`  State Account:        ${statePda.toString()}`);
  console.log(`  Version:              ${state.version}`);
  console.log('');

  // Token Configuration
  console.log('Token Configuration:');
  console.log(`  Mint:                 ${config.mint}`);
  console.log(`  Decimals:             ${config.decimals}`);
  console.log(`  Token Program:        ${config.tokenProgram}`);
  console.log('');

  // Pool Accounts
  console.log('Pool Accounts:');
  console.log(`  Pool Signer:          ${config.poolSigner}`);
  console.log(`  Pool Token Account:   ${config.poolTokenAccount}`);
  console.log('');

  // Governance
  console.log('Governance:');
  console.log(`  Owner:                ${config.owner}`);
  const proposedOwnerStr =
    config.proposedOwner === '11111111111111111111111111111111' ? 'None' : config.proposedOwner;
  console.log(`  Proposed Owner:       ${proposedOwnerStr}`);
  console.log(`  Rate Limit Admin:     ${config.rateLimitAdmin}`);
  console.log('');

  // Configuration
  console.log('Configuration:');
  console.log(`  Router:               ${config.router}`);
  console.log(`  Router Onramp Auth:   ${config.routerOnrampAuthority}`);
  console.log(`  RMN Remote:           ${config.rmnRemote}`);
  console.log('');

  // Access Control
  console.log('Access Control:');
  console.log(`  Allow List Enabled:   ${config.listEnabled}`);
  console.log(`  Allow List Size:      ${config.allowList.length} address(es)`);

  if (config.allowList.length === 0) {
    console.log('  Allow List:           Empty');
  } else if (config.allowList.length <= 5) {
    console.log('  Allow List:');
    config.allowList.forEach((addr, index) => {
      console.log(`    ${index + 1}. ${addr}`);
    });
  } else {
    console.log('  Allow List:');
    // Show first 3
    for (let i = 0; i < 3; i++) {
      const address = config.allowList[i];
      if (address) {
        console.log(`    ${i + 1}. ${address}`);
      }
    }
    console.log(`    ... (${config.allowList.length - 5} more addresses)`);
    // Show last 2
    for (let i = config.allowList.length - 2; i < config.allowList.length; i++) {
      const address = config.allowList[i];
      if (address) {
        console.log(`    ${i + 1}. ${address}`);
      }
    }
  }
  console.log('');

  // Lockrelease-specific fields
  if (isLockrelease && config.rebalancer && config.canAcceptLiquidity !== undefined) {
    console.log('Lockrelease-Specific:');
    console.log(`  Rebalancer:           ${config.rebalancer}`);
    console.log(`  Can Accept Liquidity: ${config.canAcceptLiquidity}`);
    console.log('');
  }
}

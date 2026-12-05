import { Command } from 'commander';
import { BIN_NAME } from '../../utils/package-info.js';
import { initializePoolCommand } from './initialize-pool.js';
import { createTokenAccountCommand } from './create-token-account.js';
import { acceptOwnershipCommand } from './accept-ownership.js';
import { getChainConfigCommand } from './get-chain-config.js';
import { getStateCommand } from './get-state.js';
import { transferOwnershipCommand } from './transfer-ownership.js';
import { setRateLimitAdminCommand } from './set-rate-limit-admin.js';
import { configureAllowListCommand } from './configure-allow-list.js';
import { removeFromAllowListCommand } from './remove-from-allow-list.js';
import { initChainRemoteConfigCommand } from './init-chain-remote-config.js';
import { editChainRemoteConfigCommand } from './edit-chain-remote-config.js';
import { deleteChainConfigCommand } from './delete-chain-config.js';
import { appendRemotePoolAddressesCommand } from './append-remote-pool-addresses.js';
import { setChainRateLimitCommand } from './set-chain-rate-limit.js';
import { provideLiquidityCommand } from './provide-liquidity.js';
import { withdrawLiquidityCommand } from './withdraw-liquidity.js';
import { setRebalancerCommand } from './set-rebalancer.js';
import { setCanAcceptLiquidityCommand } from './set-can-accept-liquidity.js';
import { initChainConfigV2Command } from './init-chain-config-v2.js';
import { editChainConfigV2Command } from './edit-chain-config-v2.js';
import { getChainConfigV2Command } from './get-chain-config-v2.js';
import { initFastFinalityRateLimitCommand } from './init-fast-finality-rate-limit.js';
import { setFastFinalityRateLimitCommand } from './set-fast-finality-rate-limit.js';
import { deleteFastFinalityRateLimitCommand } from './delete-fast-finality-rate-limit.js';
import { withdrawFeeTokensCommand } from './withdraw-fee-tokens.js';
import { applyExecuteAuthority } from '../../utils/keypair.js';

/**
 * Lock/Release Token Pool commands
 */
export function createLockReleaseCommands(): Command {
  const lockrelease = new Command('lockrelease-token-pool')
    .description('Lock/Release Token Pool Program commands')
    .alias('lr')
    .requiredOption(
      '--instruction <instruction>',
      'Instruction to execute (initialize-pool, create-token-account, accept-ownership, transfer-ownership, set-rate-limit-admin, get-state, get-chain-config, init-chain-remote-config, edit-chain-remote-config, set-chain-rate-limit, append-remote-pool-addresses, delete-chain-config, configure-allow-list, remove-from-allow-list, provide-liquidity, withdraw-liquidity, set-rebalancer, set-can-accept-liquidity, init-chain-config-v2, edit-chain-config-v2, get-chain-config-v2, init-fast-finality-rate-limit, set-fast-finality-rate-limit, delete-fast-finality-rate-limit, withdraw-fee-tokens)'
    )
    .option(
      '--program-id <programId>',
      'Lockrelease token pool program ID (required for all instructions)'
    )
    .option('--mint <mint>', 'Token mint address (required for all instructions)')
    .option('--authority <authority>', 'Authority address (required for all instructions)')

    // transferOwnership specific options
    .option(
      '--proposed-owner <proposedOwner>',
      'Proposed new owner public key (required for transfer-ownership)'
    )

    // setRateLimitAdmin specific options
    .option(
      '--new-rate-limit-admin <newRateLimitAdmin>',
      'New rate limit admin public key (required for set-rate-limit-admin)'
    )

    // initChainRemoteConfig / editChainRemoteConfig specific options
    .option(
      '--pool-addresses <json>',
      'JSON array of pool addresses for init-chain-remote-config and edit-chain-remote-config (init must be empty; if omitted on edit, existing addresses will be cleared)',
      '[]'
    )
    .option(
      '--token-address <address>',
      'Remote token address (required for init/edit-chain-remote-config)'
    )
    .option('--decimals <decimals>', 'Token decimals (required for init/edit-chain-remote-config)')
    .option(
      '--remote-chain-selector <selector>',
      'Remote chain selector (required for set-chain-rate-limit, init-chain-remote-config, edit-chain-remote-config, append-remote-pool-addresses, delete-chain-config and get-chain-config)'
    )

    // appendRemotePoolAddresses specific options
    .option(
      '--addresses <json>',
      'JSON array of addresses to append (required for append-remote-pool-addresses)'
    )

    // configureAllowList specific options
    .option(
      '--add <json>',
      'JSON array of addresses to add to allow list (required for configure-allow-list)'
    )
    .option(
      '--enabled <enabled>',
      'Enable allow list (true/false) (required for configure-allow-list)'
    )

    // removeFromAllowList specific options
    .option(
      '--remove <json>',
      'JSON array of addresses to remove from allow list (required for remove-from-allow-list)'
    )

    // setChainRateLimit specific options
    .option(
      '--inbound-enabled <enabled>',
      'Enable inbound rate limiting (true/false) (required for set-chain-rate-limit)'
    )
    .option(
      '--inbound-capacity <capacity>',
      'Inbound rate limit capacity (required for set-chain-rate-limit)'
    )
    .option(
      '--inbound-rate <rate>',
      'Inbound rate limit refill rate per second (required for set-chain-rate-limit)'
    )
    .option(
      '--outbound-enabled <enabled>',
      'Enable outbound rate limiting (true/false) (required for set-chain-rate-limit)'
    )
    .option(
      '--outbound-capacity <capacity>',
      'Outbound rate limit capacity (required for set-chain-rate-limit)'
    )
    .option(
      '--outbound-rate <rate>',
      'Outbound rate limit refill rate per second (required for set-chain-rate-limit)'
    )

    // CCIP 2.0: init/edit-chain-config-v2 section flags. Each section (finality, fees, CCVs) is
    // opt-in: pass any of its flags to write it; omit all of them to keep the current value
    // (edit) or the default (init).
    .option(
      '--block-depth <depth>',
      'CCIP 2.0: lowest block depth allowed for faster-than-finality transfers (1-65535; omit for full finality only)'
    )
    .option(
      '--allow-safe <boolean>',
      'CCIP 2.0: also allow transfers using the safe head (true/false)'
    )
    .option(
      '--fee-enabled <boolean>',
      "CCIP 2.0: enable the lane's token transfer fee config (true/false; required when any fee flag is set)"
    )
    .option(
      '--dest-gas-overhead <gas>',
      'CCIP 2.0: gas charged to execute the token transfer on the destination chain'
    )
    .option(
      '--dest-bytes-overhead <bytes>',
      'CCIP 2.0: data availability bytes (at least 32 for an enabled fee config)'
    )
    .option(
      '--finality-fee-usd-cents <cents>',
      'CCIP 2.0: fee for default-finality transfers, multiples of 0.01 USD'
    )
    .option(
      '--fast-finality-fee-usd-cents <cents>',
      'CCIP 2.0: fee for faster-than-finality transfers, multiples of 0.01 USD'
    )
    .option(
      '--finality-bps-fee <bps>',
      'CCIP 2.0: basis points deducted from default-finality transfers (0-10000)'
    )
    .option(
      '--fast-finality-bps-fee <bps>',
      'CCIP 2.0: basis points deducted from faster-than-finality transfers (0-10000)'
    )
    .option(
      '--outbound-ccvs <json>',
      'CCIP 2.0: JSON array of CCV addresses required for transfers to the remote chain'
    )
    .option(
      '--threshold-outbound-ccvs <json>',
      'CCIP 2.0: JSON array of extra outbound CCVs required from the threshold amount'
    )
    .option(
      '--inbound-ccvs <json>',
      'CCIP 2.0: JSON array of CCV addresses required for transfers from the remote chain'
    )
    .option(
      '--threshold-inbound-ccvs <json>',
      'CCIP 2.0: JSON array of extra inbound CCVs required from the threshold amount'
    )
    .option(
      '--ccv-threshold-amount <amount>',
      'CCIP 2.0: transfer amount from which the threshold CCVs apply (0 disables them)'
    )
    // CCIP 2.0: withdraw-fee-tokens
    .option(
      '--fee-token-mint <mint>',
      "CCIP 2.0: mint of the fee token to withdraw (LINK, wrapped SOL, or the pool's own mint)"
    )
    .option(
      '--fee-recipient <pubkey>',
      'CCIP 2.0: wallet or vault whose ATA receives the withdrawn fees (withdraw-fee-tokens)'
    )
    .option(
      '--fee-amount <amount>',
      'CCIP 2.0: amount to withdraw in fee-token base units (omit for the whole balance; withdraw-fee-tokens)'
    )

    // Liquidity operations specific options
    .option(
      '--amount <amount>',
      'Amount to provide/withdraw (in smallest token units) (required for provide/withdraw-liquidity)'
    )
    .option(
      '--auto-approve',
      'provide-liquidity only: prepend the SPL Approve for the pool signer PDA, so the delegation cannot be spent or replaced before the transfer'
    )

    // setRebalancer specific options
    .option('--rebalancer <rebalancer>', 'Rebalancer address (required for set-rebalancer)')

    // setCanAcceptLiquidity specific options
    .option(
      '--allow <allow>',
      'Allow liquidity operations (true/false) (required for set-can-accept-liquidity)'
    )
    .hook('preAction', thisCommand => {
      // Environment/RPC validation is handled by the global preAction hook
      const globalOpts = thisCommand.parent?.opts() || {};
      if (!globalOpts.resolvedRpcUrl) {
        console.error('❌ Either --env or --rpc-url is required for transaction commands');
        console.error('💡 Use --env devnet or --rpc-url "https://custom-endpoint.com"');
        process.exit(1);
      }

      // Validate instruction-specific requirements
      const options = thisCommand.opts();

      // Common required options for all instructions
      if (!options.programId || !options.mint) {
        console.error('❌ All instructions require: --program-id and --mint');
        process.exit(1);
      }

      // Most instructions also require --authority (except read-only operations)
      const readOnlyInstructions = ['get-state', 'get-chain-config', 'get-chain-config-v2'];
      if (globalOpts.execute && readOnlyInstructions.includes(options.instruction)) {
        console.error('❌ --execute is not supported for read-only instructions');
        process.exit(1);
      }
      applyExecuteAuthority(thisCommand, options, globalOpts);
      if (!readOnlyInstructions.includes(options.instruction) && !options.authority) {
        console.error('❌ This instruction requires: --authority');
        console.error(
          `💡 Read-only operations (${readOnlyInstructions.join(', ')}) do not require --authority`
        );
        process.exit(1);
      }

      // CCIP 2.0 instruction-specific requirements
      if (
        options.instruction === 'init-chain-config-v2' ||
        options.instruction === 'edit-chain-config-v2' ||
        options.instruction === 'get-chain-config-v2' ||
        options.instruction === 'delete-fast-finality-rate-limit'
      ) {
        if (!options.remoteChainSelector) {
          console.error(`❌ ${options.instruction} instruction requires: --remote-chain-selector`);
          process.exit(1);
        }
      } else if (
        options.instruction === 'init-fast-finality-rate-limit' ||
        options.instruction === 'set-fast-finality-rate-limit'
      ) {
        const requiredFtf = [
          'remoteChainSelector',
          'inboundEnabled',
          'inboundCapacity',
          'inboundRate',
          'outboundEnabled',
          'outboundCapacity',
          'outboundRate',
        ];
        const missing = requiredFtf.filter(opt => !options[opt]);
        if (missing.length > 0) {
          console.error(
            `❌ ${options.instruction} instruction requires: ${missing.map(opt => `--${opt.replace(/([A-Z])/g, '-$1').toLowerCase()}`).join(', ')}`
          );
          process.exit(1);
        }
      } else if (options.instruction === 'withdraw-fee-tokens') {
        const requiredWd = ['feeTokenMint', 'feeRecipient'];
        const missing = requiredWd.filter(opt => !options[opt]);
        if (missing.length > 0) {
          console.error(
            `❌ withdraw-fee-tokens instruction requires: ${missing.map(opt => `--${opt.replace(/([A-Z])/g, '-$1').toLowerCase()}`).join(', ')}`
          );
          process.exit(1);
        }
      }
    })
    .addHelpText(
      'after',
      `
Examples:
  # Initialize pool
  ${BIN_NAME} lockrelease-token-pool --env devnet \\
    --instruction initialize-pool \\
    --program-id "8eqh8wppT9c5rw4ERqNCffvU6cNFJWff9WmkcYtmGiqC" \\
    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\
    --authority "59eNrRrxrZMdqJxS7J3WGaV4MLLog2er14kePiWVjXtY"

  # Set rebalancer
  ${BIN_NAME} lockrelease-token-pool --env devnet \\
    --instruction set-rebalancer \\
    --program-id "8eqh8wppT9c5rw4ERqNCffvU6cNFJWff9WmkcYtmGiqC" \\
    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\
    --authority "59eNrRrxrZMdqJxS7J3WGaV4MLLog2er14kePiWVjXtY" \\
    --rebalancer "RebalancerAddress123456789..."

  # Provide liquidity
  ${BIN_NAME} lockrelease-token-pool --env devnet \\
    --instruction provide-liquidity \\
    --program-id "8eqh8wppT9c5rw4ERqNCffvU6cNFJWff9WmkcYtmGiqC" \\
    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\
    --authority "RebalancerAddress123456789..." \\
    --amount "1000000000"

  # Withdraw liquidity
  ${BIN_NAME} lockrelease-token-pool --env devnet \\
    --instruction withdraw-liquidity \\
    --program-id "8eqh8wppT9c5rw4ERqNCffvU6cNFJWff9WmkcYtmGiqC" \\
    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\
    --authority "RebalancerAddress123456789..." \\
    --amount "500000000"

Available Instructions:
  • initialize-pool              Initialize the pool state
  • accept-ownership             Accept ownership transfer
  • transfer-ownership           Transfer pool ownership
  • set-rate-limit-admin         Set the rate limit admin for a token pool
  • get-state                    Read and display the current state of a token pool
  • get-chain-config             Read and display chain configuration and rate limits for a remote chain
  • init-chain-remote-config     Initialize remote chain configuration
  • edit-chain-remote-config     Edit existing remote chain configuration
  • append-remote-pool-addresses Append addresses to remote pool config
  • delete-chain-config          Delete chain configuration
  • configure-allow-list         Configure allow list
  • remove-from-allow-list       Remove from allow list
  • set-chain-rate-limit         Set rate limits for a chain
  • provide-liquidity            Provide liquidity to pool (rebalancer only)
  • withdraw-liquidity           Withdraw liquidity from pool (rebalancer only)
  • set-rebalancer               Set the pool rebalancer (owner only)
`
    )
    .action((options, command) => {
      // Route to the appropriate instruction handler
      if (options.instruction === 'initialize-pool') {
        initializePoolCommand(options, command);
      } else if (options.instruction === 'create-token-account') {
        createTokenAccountCommand(options, command);
      } else if (options.instruction === 'accept-ownership') {
        acceptOwnershipCommand(options, command);
      } else if (options.instruction === 'transfer-ownership') {
        transferOwnershipCommand(options, command);
      } else if (options.instruction === 'set-rate-limit-admin') {
        setRateLimitAdminCommand(options, command);
      } else if (options.instruction === 'get-state') {
        getStateCommand(options, command);
      } else if (options.instruction === 'get-chain-config') {
        getChainConfigCommand(options, command);
      } else if (options.instruction === 'init-chain-remote-config') {
        initChainRemoteConfigCommand(options, command);
      } else if (options.instruction === 'edit-chain-remote-config') {
        editChainRemoteConfigCommand(options, command);
      } else if (options.instruction === 'append-remote-pool-addresses') {
        appendRemotePoolAddressesCommand(options, command);
      } else if (options.instruction === 'delete-chain-config') {
        deleteChainConfigCommand(options, command);
      } else if (options.instruction === 'configure-allow-list') {
        configureAllowListCommand(options, command);
      } else if (options.instruction === 'remove-from-allow-list') {
        removeFromAllowListCommand(options, command);
      } else if (options.instruction === 'set-chain-rate-limit') {
        setChainRateLimitCommand(options, command);
      } else if (options.instruction === 'provide-liquidity') {
        provideLiquidityCommand(options, command);
      } else if (options.instruction === 'withdraw-liquidity') {
        withdrawLiquidityCommand(options, command);
      } else if (options.instruction === 'set-rebalancer') {
        setRebalancerCommand(options, command);
      } else if (options.instruction === 'set-can-accept-liquidity') {
        setCanAcceptLiquidityCommand(options, command);
      } else if (options.instruction === 'init-chain-config-v2') {
        initChainConfigV2Command(options, command);
      } else if (options.instruction === 'edit-chain-config-v2') {
        editChainConfigV2Command(options, command);
      } else if (options.instruction === 'get-chain-config-v2') {
        getChainConfigV2Command(options, command);
      } else if (options.instruction === 'init-fast-finality-rate-limit') {
        initFastFinalityRateLimitCommand(options, command);
      } else if (options.instruction === 'set-fast-finality-rate-limit') {
        setFastFinalityRateLimitCommand(options, command);
      } else if (options.instruction === 'delete-fast-finality-rate-limit') {
        deleteFastFinalityRateLimitCommand(options, command);
      } else if (options.instruction === 'withdraw-fee-tokens') {
        withdrawFeeTokensCommand(
          {
            ...options,
            recipient: options.feeRecipient,
            amount: options.feeAmount,
          },
          command
        );
      } else {
        console.error(`❌ Unknown instruction: ${options.instruction}`);
        console.error(
          'Available instructions: initialize-pool, create-token-account, accept-ownership, transfer-ownership, set-rate-limit-admin, get-state, get-chain-config, get-chain-config-v2, init-chain-remote-config, edit-chain-remote-config, append-remote-pool-addresses, delete-chain-config, configure-allow-list, remove-from-allow-list, set-chain-rate-limit, provide-liquidity, withdraw-liquidity, set-rebalancer, set-can-accept-liquidity, init-chain-config-v2, edit-chain-config-v2, init-fast-finality-rate-limit, set-fast-finality-rate-limit, delete-fast-finality-rate-limit, withdraw-fee-tokens'
        );
        process.exit(1);
      }
    });

  return lockrelease;
}

export {
  initializePoolCommand,
  acceptOwnershipCommand,
  getChainConfigCommand,
  getStateCommand,
  transferOwnershipCommand,
  setRateLimitAdminCommand,
  configureAllowListCommand,
  removeFromAllowListCommand,
  initChainRemoteConfigCommand,
  editChainRemoteConfigCommand,
  deleteChainConfigCommand,
  appendRemotePoolAddressesCommand,
  setChainRateLimitCommand,
  provideLiquidityCommand,
  withdrawLiquidityCommand,
  setRebalancerCommand,
};

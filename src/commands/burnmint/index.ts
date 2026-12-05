import { Command } from 'commander';
import { BIN_NAME } from '../../utils/package-info.js';
import { acceptOwnershipCommand } from './accept-ownership.js';
import { getChainConfigCommand } from './get-chain-config.js';
import { getStateCommand } from './get-state.js';
import { initializePoolCommand } from './initialize-pool.js';
import { createTokenAccountCommand } from './create-token-account.js';
import { setChainRateLimitCommand } from './set-chain-rate-limit.js';
import { setRateLimitAdminCommand } from './set-rate-limit-admin.js';
import { transferOwnershipCommand } from './transfer-ownership.js';
import { initChainRemoteConfigCommand } from './init-chain-remote-config.js';
import { editChainRemoteConfigCommand } from './edit-chain-remote-config.js';
import { appendRemotePoolAddressesCommand } from './append-remote-pool-addresses.js';
import { deleteChainConfigCommand } from './delete-chain-config.js';
import { configureAllowListCommand } from './configure-allow-list.js';
import { removeFromAllowListCommand } from './remove-from-allow-list.js';
import { initChainConfigV2Command } from './init-chain-config-v2.js';
import { editChainConfigV2Command } from './edit-chain-config-v2.js';
import { getChainConfigV2Command } from './get-chain-config-v2.js';
import { initFastFinalityRateLimitCommand } from './init-fast-finality-rate-limit.js';
import { setFastFinalityRateLimitCommand } from './set-fast-finality-rate-limit.js';
import { deleteFastFinalityRateLimitCommand } from './delete-fast-finality-rate-limit.js';
import { withdrawFeeTokensCommand } from './withdraw-fee-tokens.js';
import { applyExecuteAuthority } from '../../utils/keypair.js';

/**
 * Burnmint Token Pool commands
 */
export function createBurnmintCommands(): Command {
  const burnmintTokenPool = new Command('burnmint-token-pool')
    .description('Burnmint Token Pool Program commands')
    .alias('bm')
    .requiredOption(
      '--instruction <instruction>',
      'Instruction to execute (initialize-pool, create-token-account, accept-ownership, transfer-ownership, set-rate-limit-admin, get-state, get-chain-config, init-chain-remote-config, edit-chain-remote-config, set-chain-rate-limit, append-remote-pool-addresses, delete-chain-config, configure-allow-list, remove-from-allow-list, init-chain-config-v2, edit-chain-config-v2, get-chain-config-v2, init-fast-finality-rate-limit, set-fast-finality-rate-limit, delete-fast-finality-rate-limit, withdraw-fee-tokens)'
    )
    .option(
      '--program-id <programId>',
      'Burnmint token pool program ID (required for all instructions)'
    )
    .option('--mint <mint>', 'Token mint address (required for all instructions)')
    .option('--authority <authority>', 'Authority public key (required for all instructions)')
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
      'Remote token address (destination chain) as hex string (required for init/edit-chain-remote-config)'
    )
    .option(
      '--decimals <decimals>',
      'Remote token decimals 0-255 (destination chain, required for init/edit-chain-remote-config)'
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
      '--enabled <boolean>',
      'Enable or disable allow list (true/false, required for configure-allow-list)'
    )
    // removeFromAllowList specific options
    .option(
      '--remove <json>',
      'JSON array of addresses to remove from allow list (required for remove-from-allow-list)'
    )
    // setChainRateLimit specific options
    .option(
      '--remote-chain-selector <selector>',
      'Remote chain selector (required for set-chain-rate-limit, init-chain-remote-config, edit-chain-remote-config, append-remote-pool-addresses, delete-chain-config and get-chain-config)'
    )
    .option(
      '--inbound-enabled <enabled>',
      'Enable inbound rate limiting (true/false, ONLY for set-chain-rate-limit)'
    )
    .option(
      '--inbound-capacity <capacity>',
      'Inbound rate limit capacity in smallest token units (ONLY for set-chain-rate-limit)'
    )
    .option(
      '--inbound-rate <rate>',
      'Inbound rate limit refill rate per second in smallest units (ONLY for set-chain-rate-limit)'
    )
    .option(
      '--outbound-enabled <enabled>',
      'Enable outbound rate limiting (true/false, ONLY for set-chain-rate-limit)'
    )
    .option(
      '--outbound-capacity <capacity>',
      'Outbound rate limit capacity in smallest token units (ONLY for set-chain-rate-limit)'
    )
    .option(
      '--outbound-rate <rate>',
      'Outbound rate limit refill rate per second in smallest units (ONLY for set-chain-rate-limit)'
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
      '--recipient <pubkey>',
      'CCIP 2.0: wallet or vault whose ATA receives the withdrawn fees (withdraw-fee-tokens)'
    )
    .option(
      '--amount <amount>',
      'CCIP 2.0: amount to withdraw in fee-token base units (omit for the whole balance; withdraw-fee-tokens)'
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

      if (options.instruction === 'accept-ownership') {
        // accept-ownership only needs the common options
      } else if (options.instruction === 'transfer-ownership') {
        if (!options.proposedOwner) {
          console.error('❌ transfer-ownership instruction requires: --proposed-owner');
          console.error('');
          console.error('Example:');
          console.error(`  $ ${BIN_NAME} burnmint-token-pool --instruction transfer-ownership \\`);
          console.error('    --program-id "3BrkN1XcyeafuMZxomLZBUVdasEtpdMmpWfsEQmzN7vo" \\');
          console.error('    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\');
          console.error('    --authority "59eNrRrxrZMdqJxS7J3WGaV4MLLog2er14kePiWVjXtY" \\');
          console.error('    --proposed-owner "NewOwnerPublicKey123456789..."');
          process.exit(1);
        }
      } else if (options.instruction === 'set-rate-limit-admin') {
        if (!options.newRateLimitAdmin) {
          console.error('❌ set-rate-limit-admin instruction requires: --new-rate-limit-admin');
          console.error('');
          console.error('Example:');
          console.error(
            `  $ ${BIN_NAME} burnmint-token-pool --instruction set-rate-limit-admin \\`
          );
          console.error('    --program-id "3BrkN1XcyeafuMZxomLZBUVdasEtpdMmpWfsEQmzN7vo" \\');
          console.error('    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\');
          console.error('    --authority "59eNrRrxrZMdqJxS7J3WGaV4MLLog2er14kePiWVjXtY" \\');
          console.error('    --new-rate-limit-admin "NewRateLimitAdminPublicKey123456789..."');
          process.exit(1);
        }
      } else if (options.instruction === 'init-chain-remote-config') {
        const requiredInitChainRemoteConfig = [
          'remoteChainSelector',
          'poolAddresses',
          'tokenAddress',
          'decimals',
        ];

        const missing = requiredInitChainRemoteConfig.filter(opt => !options[opt]);
        if (missing.length > 0) {
          console.error(
            `❌ init-chain-remote-config instruction requires: ${missing.map(opt => `--${opt.replace(/([A-Z])/g, '-$1').toLowerCase()}`).join(', ')}`
          );
          console.error('');
          console.error('Example:');
          console.error(
            `  $ ${BIN_NAME} burnmint-token-pool --instruction init-chain-remote-config \\`
          );
          console.error('    --program-id "3BrkN1XcyeafuMZxomLZBUVdasEtpdMmpWfsEQmzN7vo" \\');
          console.error('    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\');
          console.error('    --authority "59eNrRrxrZMdqJxS7J3WGaV4MLLog2er14kePiWVjXtY" \\');
          console.error('    --remote-chain-selector "1234567890" \\');
          // init requires an EMPTY pool address list; append remote pools afterwards
          console.error("    --pool-addresses '[]' \\");
          console.error('    --token-address "0x9876dcba..." \\');
          console.error('    --decimals "18"');
          process.exit(1);
        }
      } else if (options.instruction === 'edit-chain-remote-config') {
        const requiredEditChainRemoteConfig = [
          'remoteChainSelector',
          'poolAddresses',
          'tokenAddress',
          'decimals',
        ];

        const missing = requiredEditChainRemoteConfig.filter(opt => !options[opt]);
        if (missing.length > 0) {
          console.error(
            `❌ edit-chain-remote-config instruction requires: ${missing.map(opt => `--${opt.replace(/([A-Z])/g, '-$1').toLowerCase()}`).join(', ')}`
          );
          console.error('');
          console.error('Example:');
          console.error(
            `  $ ${BIN_NAME} burnmint-token-pool --instruction edit-chain-remote-config \\`
          );
          console.error('    --program-id "3BrkN1XcyeafuMZxomLZBUVdasEtpdMmpWfsEQmzN7vo" \\');
          console.error('    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\');
          console.error('    --authority "59eNrRrxrZMdqJxS7J3WGaV4MLLog2er14kePiWVjXtY" \\');
          console.error('    --remote-chain-selector "1234567890" \\');
          console.error('    --pool-addresses \'["0x1234abcd...", "0x5678efgh..."]\' \\');
          console.error('    --token-address "0x9876dcba..." \\');
          console.error('    --decimals "18"');
          process.exit(1);
        }
      } else if (options.instruction === 'append-remote-pool-addresses') {
        const requiredAppendRemotePoolAddresses = ['remoteChainSelector', 'addresses'];

        const missing = requiredAppendRemotePoolAddresses.filter(opt => !options[opt]);
        if (missing.length > 0) {
          console.error(
            `❌ append-remote-pool-addresses instruction requires: ${missing.map(opt => `--${opt.replace(/([A-Z])/g, '-$1').toLowerCase()}`).join(', ')}`
          );
          console.error('');
          console.error('Example:');
          console.error(
            `  $ ${BIN_NAME} burnmint-token-pool --instruction append-remote-pool-addresses \\`
          );
          console.error('    --program-id "3BrkN1XcyeafuMZxomLZBUVdasEtpdMmpWfsEQmzN7vo" \\');
          console.error('    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\');
          console.error('    --authority "59eNrRrxrZMdqJxS7J3WGaV4MLLog2er14kePiWVjXtY" \\');
          console.error('    --remote-chain-selector "1234567890" \\');
          console.error('    --addresses \'["0x1234abcd...", "0x5678efgh..."]\'');
          process.exit(1);
        }
      } else if (options.instruction === 'delete-chain-config') {
        if (!options.remoteChainSelector) {
          console.error('❌ delete-chain-config instruction requires: --remote-chain-selector');
          console.error('');
          console.error('Example:');
          console.error(
            `  $ ${BIN_NAME} burnmint-token-pool --instruction delete-chain-config \\\\`
          );
          console.error('    --program-id "3BrkN1XcyeafuMZxomLZBUVdasEtpdMmpWfsEQmzN7vo" \\\\');
          console.error('    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\\\');
          console.error('    --authority "59eNrRrxrZMdqJxS7J3WGaV4MLLog2er14kePiWVjXtY" \\\\');
          console.error('    --remote-chain-selector "1234567890"');
          process.exit(1);
        }
      } else if (options.instruction === 'configure-allow-list') {
        const requiredConfigureAllowList = ['add', 'enabled'];

        const missing = requiredConfigureAllowList.filter(opt => !options[opt]);
        if (missing.length > 0) {
          console.error(
            `❌ configure-allow-list instruction requires: ${missing.map(opt => `--${opt.replace(/([A-Z])/g, '-$1').toLowerCase()}`).join(', ')}`
          );
          console.error('');
          console.error('Example:');
          console.error(
            `  $ ${BIN_NAME} burnmint-token-pool --instruction configure-allow-list \\\\`
          );
          console.error('    --program-id "3BrkN1XcyeafuMZxomLZBUVdasEtpdMmpWfsEQmzN7vo" \\\\');
          console.error('    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\\\');
          console.error('    --authority "59eNrRrxrZMdqJxS7J3WGaV4MLLog2er14kePiWVjXtY" \\\\');
          console.error(
            '    --add \'["11111111111111111111111111111112", "22222222222222222222222222222223"]\' \\\\'
          );
          console.error('    --enabled "true"');
          process.exit(1);
        }
      } else if (options.instruction === 'remove-from-allow-list') {
        if (!options.remove) {
          console.error('❌ remove-from-allow-list instruction requires: --remove');
          console.error('');
          console.error('Example:');
          console.error(
            `  $ ${BIN_NAME} burnmint-token-pool --instruction remove-from-allow-list \\\\`
          );
          console.error('    --program-id "3BrkN1XcyeafuMZxomLZBUVdasEtpdMmpWfsEQmzN7vo" \\\\');
          console.error('    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\\\');
          console.error('    --authority "59eNrRrxrZMdqJxS7J3WGaV4MLLog2er14kePiWVjXtY" \\\\');
          console.error(
            '    --remove \'["11111111111111111111111111111112", "22222222222222222222222222222223"]\''
          );
          process.exit(1);
        }
      } else if (options.instruction === 'set-chain-rate-limit') {
        const requiredSetChainRateLimit = [
          'remoteChainSelector',
          'inboundEnabled',
          'inboundCapacity',
          'inboundRate',
          'outboundEnabled',
          'outboundCapacity',
          'outboundRate',
        ];

        const missing = requiredSetChainRateLimit.filter(opt => !options[opt]);
        if (missing.length > 0) {
          console.error(
            `❌ set-chain-rate-limit instruction requires: ${missing.map(opt => `--${opt.replace(/([A-Z])/g, '-$1').toLowerCase()}`).join(', ')}`
          );
          console.error('');
          console.error('Example:');
          console.error(
            `  $ ${BIN_NAME} burnmint-token-pool --instruction set-chain-rate-limit \\`
          );
          console.error('    --program-id "3BrkN1XcyeafuMZxomLZBUVdasEtpdMmpWfsEQmzN7vo" \\');
          console.error('    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\');
          console.error('    --authority "59eNrRrxrZMdqJxS7J3WGaV4MLLog2er14kePiWVjXtY" \\');
          console.error('    --remote-chain-selector "1234567890" \\');
          console.error('    --inbound-enabled "true" \\');
          console.error('    --inbound-capacity "1000000" \\');
          console.error('    --inbound-rate "1000" \\');
          console.error('    --outbound-enabled "false" \\');
          console.error('    --outbound-capacity "0" \\');
          console.error('    --outbound-rate "0"');
          process.exit(1);
        }
      } else if (
        options.instruction === 'init-chain-config-v2' ||
        options.instruction === 'edit-chain-config-v2'
      ) {
        if (!options.remoteChainSelector) {
          console.error(`❌ ${options.instruction} instruction requires: --remote-chain-selector`);
          console.error('');
          console.error('Example (configure FTF + CCVs on a lane):');
          console.error(
            `  $ ${BIN_NAME} burnmint-token-pool --instruction init-chain-config-v2 \\`
          );
          console.error('    --program-id "3BrkN1XcyeafuMZxomLZBUVdasEtpdMmpWfsEQmzN7vo" \\');
          console.error('    --mint "EL4xtGMgYoYtM4FcFnehiQJZFM2AsfqdFikgZK2y9GCo" \\');
          console.error('    --authority "59eNrRrxrZMdqJxS7J3WGaV4MLLog2er14kePiWVjXtY" \\');
          console.error('    --remote-chain-selector "16015286601757825753" \\');
          console.error('    --block-depth "10" \\');
          console.error('    --outbound-ccvs \'["CCV1PublicKey..."]\' \\');
          console.error('    --ccv-threshold-amount "1000000"');
          process.exit(1);
        }
      } else if (options.instruction === 'get-chain-config-v2') {
        if (!options.remoteChainSelector) {
          console.error('❌ get-chain-config-v2 instruction requires: --remote-chain-selector');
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
      } else if (options.instruction === 'delete-fast-finality-rate-limit') {
        if (!options.remoteChainSelector) {
          console.error(
            '❌ delete-fast-finality-rate-limit instruction requires: --remote-chain-selector'
          );
          process.exit(1);
        }
      } else if (options.instruction === 'withdraw-fee-tokens') {
        const requiredWd = ['feeTokenMint', 'recipient'];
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
  # Accept ownership using environment (recommended)
  $ ${BIN_NAME} --env devnet burnmint-token-pool \\
    --instruction accept-ownership \\
    --program-id "BurnMintProgramID123456789..." \\
    --mint "TokenMintAddress123456789..." \\
    --authority "NewAuthorityPublicKey123456789..."

  # Transfer ownership to a new owner
  $ ${BIN_NAME} --env devnet burnmint-token-pool \\
    --instruction transfer-ownership \\
    --program-id "BurnMintProgramID123456789..." \\
    --mint "TokenMintAddress123456789..." \\
    --authority "CurrentOwnerPublicKey123456789..." \\
    --proposed-owner "NewOwnerPublicKey123456789..."

  # Initialize remote chain configuration
  $ ${BIN_NAME} --env devnet burnmint-token-pool \\
    --instruction init-chain-remote-config \\
    --program-id "BurnMintProgramID123456789..." \\
    --mint "TokenMintAddress123456789..." \\
    --authority "AuthorityPublicKey123456789..." \\
    --remote-chain-selector "1234567890" \\
    --token-address "0x9876dcba..." \\
    --decimals "18"

  # Edit existing remote chain configuration
  $ ${BIN_NAME} --env devnet burnmint-token-pool \\
    --instruction edit-chain-remote-config \\
    --program-id "BurnMintProgramID123456789..." \\
    --mint "TokenMintAddress123456789..." \\
    --authority "AuthorityPublicKey123456789..." \\
    --remote-chain-selector "1234567890" \\
    --pool-addresses '["0x1234abcd...", "0x5678efgh..."]' \\
    --token-address "0x9876dcba..." \\
    --decimals "18"

  # Append addresses to existing remote pool configuration
  $ ${BIN_NAME} --env devnet burnmint-token-pool \\
    --instruction append-remote-pool-addresses \\
    --program-id "BurnMintProgramID123456789..." \\
    --mint "TokenMintAddress123456789..." \\
    --authority "AuthorityPublicKey123456789..." \\
    --remote-chain-selector "1234567890" \\
    --addresses '["0xnew1234...", "0xnew5678..."]'

  # Delete chain configuration
  $ ${BIN_NAME} --env devnet burnmint-token-pool \\
    --instruction delete-chain-config \\
    --program-id "BurnMintProgramID123456789..." \\
    --mint "TokenMintAddress123456789..." \\
    --authority "AuthorityPublicKey123456789..." \\
    --remote-chain-selector "1234567890"

  # Configure allow list for addresses
  $ ${BIN_NAME} --env devnet burnmint-token-pool \\
    --instruction configure-allow-list \\
    --program-id "BurnMintProgramID123456789..." \\
    --mint "TokenMintAddress123456789..." \\
    --authority "AuthorityPublicKey123456789..." \\
    --add '["11111111111111111111111111111112", "22222222222222222222222222222223"]' \\
    --enabled "true"

  # Remove addresses from allow list
  $ ${BIN_NAME} --env devnet burnmint-token-pool \\
    --instruction remove-from-allow-list \\
    --program-id "BurnMintProgramID123456789..." \\
    --mint "TokenMintAddress123456789..." \\
    --authority "AuthorityPublicKey123456789..." \\
    --remove '["11111111111111111111111111111112", "33333333333333333333333333333334"]'

  # Set chain rate limit for remote chain
  $ ${BIN_NAME} --env devnet burnmint-token-pool \\
    --instruction set-chain-rate-limit \\
    --program-id "BurnMintProgramID123456789..." \\
    --mint "TokenMintAddress123456789..." \\
    --authority "AuthorityPublicKey123456789..." \\
    --remote-chain-selector "1234567890" \\
    --inbound-enabled "true" \\
    --inbound-capacity "1000000" \\
    --inbound-rate "1000" \\
    --outbound-enabled "false" \\
    --outbound-capacity "0" \\
    --outbound-rate "0"

  # Using custom RPC URL (advanced)
  $ ${BIN_NAME} --rpc-url "https://custom-rpc.com" \\
    burnmint-token-pool --instruction accept-ownership \\
    --program-id "Your_Program_ID" \\
    --mint "Your_Token_Mint" \\
    --authority "Your_Authority"

  # With verbose logging for debugging
  $ ${BIN_NAME} --verbose --env testnet \\
    burnmint-token-pool --instruction accept-ownership \\
    --program-id "..." --mint "..." --authority "..."

Available Instructions:

🏗️  Pool Management:
  • initialize-pool              Initialize a new burn-mint token pool
  • accept-ownership             Accept ownership of a token pool
  • transfer-ownership           Transfer ownership to a new owner
  • set-rate-limit-admin         Set the rate limit admin for a token pool

📖 Read Operations:
  • get-state                    Read and display the current state of a token pool
  • get-chain-config             Read and display chain configuration and rate limits for a remote chain

⚙️  Chain Configuration (Pool Addresses & Token Info):
  • init-chain-remote-config     Initialize remote chain config (pool addresses, token address, decimals)
  • edit-chain-remote-config     Edit remote chain config (pool addresses, token address, decimals ONLY)
  • append-remote-pool-addresses Append addresses to existing remote pool configuration
  • delete-chain-config          Delete entire chain configuration

🚦 Rate Limiting (Separate from Chain Config):
  • set-chain-rate-limit         Configure inbound/outbound rate limits (must run AFTER init-chain-remote-config)

🆕 CCIP 2.0 (Chain Config V2, FTF, Fees):
  • init-chain-config-v2         Create a lane's 2.0 config: allowed finality, transfer fees, CCVs (opt-in sections)
  • edit-chain-config-v2         Edit a lane's 2.0 config; omitted sections keep their current value
  • get-chain-config-v2          Read a lane's 2.0 config and FTF rate-limit override
  • init-fast-finality-rate-limit    Create separate FTF rate-limit buckets for a lane
  • set-fast-finality-rate-limit     Update a lane's FTF rate-limit buckets
  • delete-fast-finality-rate-limit  Remove a lane's FTF override (falls back to standard limits)
  • withdraw-fee-tokens          Withdraw accrued fees (LINK/wSOL/in-token BPS) from the pool's fee vault

🛡️  Access Control:
  • configure-allow-list         Configure allowed addresses list
  • remove-from-allow-list       Remove addresses from allowed list

💡 IMPORTANT: Rate limits are separate from chain config! Use init-chain-remote-config first, then set-chain-rate-limit.

💡 Tips:
  • Use --env devnet for testing (cleaner than full URLs)
  • Use --env mainnet for production (be careful!)
  • Arguments can be in any order for better UX
  • Copy the generated Base58 transaction into Squads multisig
  • All public keys must be valid Base58 format (44 characters)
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
        withdrawFeeTokensCommand(options, command);
      } else {
        console.error(`❌ Unknown instruction: ${options.instruction}`);
        console.error(
          'Available instructions: initialize-pool, create-token-account, accept-ownership, transfer-ownership, set-rate-limit-admin, get-state, get-chain-config, get-chain-config-v2, init-chain-remote-config, edit-chain-remote-config, set-chain-rate-limit, append-remote-pool-addresses, delete-chain-config, configure-allow-list, remove-from-allow-list, init-chain-config-v2, edit-chain-config-v2, init-fast-finality-rate-limit, set-fast-finality-rate-limit, delete-fast-finality-rate-limit, withdraw-fee-tokens'
        );
        process.exit(1);
      }
    });

  return burnmintTokenPool;
}

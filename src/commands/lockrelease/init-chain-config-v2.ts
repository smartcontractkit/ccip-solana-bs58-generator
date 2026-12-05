import type { CommandContext, ChainConfigV2Options } from '../../types/command.js';
import { initChainConfigV2 } from '../shared/init-chain-config-v2.js';

/**
 * Init chain config v2 command for lockrelease-token-pool
 */
export async function initChainConfigV2Command(
  options: ChainConfigV2Options,
  command: CommandContext
): Promise<void> {
  return initChainConfigV2(options, command, 'lockrelease-token-pool');
}

import type { CommandContext, ChainConfigV2Options } from '../../types/command.js';
import { editChainConfigV2 } from '../shared/edit-chain-config-v2.js';

/**
 * Edit chain config v2 command for lockrelease-token-pool
 */
export async function editChainConfigV2Command(
  options: ChainConfigV2Options,
  command: CommandContext
): Promise<void> {
  return editChainConfigV2(options, command, 'lockrelease-token-pool');
}

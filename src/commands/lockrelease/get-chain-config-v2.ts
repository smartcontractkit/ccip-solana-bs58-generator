import type { CommandContext, GetChainConfigV2Options } from '../../types/command.js';
import { getChainConfigV2 } from '../shared/get-chain-config-v2.js';

export async function getChainConfigV2Command(
  options: GetChainConfigV2Options,
  command: CommandContext
): Promise<void> {
  return getChainConfigV2(options, command, 'lockrelease-token-pool');
}

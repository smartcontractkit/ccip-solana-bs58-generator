import type { CommandContext, WithdrawFeeTokensOptions } from '../../types/command.js';
import { withdrawFeeTokens } from '../shared/withdraw-fee-tokens.js';

/**
 * Withdraw fee tokens command for burnmint-token-pool
 */
export async function withdrawFeeTokensCommand(
  options: WithdrawFeeTokensOptions,
  command: CommandContext
): Promise<void> {
  return withdrawFeeTokens(options, command, 'burnmint-token-pool');
}

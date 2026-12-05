import type { CommandContext, FastFinalityRateLimitOptions } from '../../types/command.js';
import { initFastFinalityRateLimit } from '../shared/fast-finality-rate-limit.js';

/**
 * Init fast-finality rate limit command for burnmint-token-pool
 */
export async function initFastFinalityRateLimitCommand(
  options: FastFinalityRateLimitOptions,
  command: CommandContext
): Promise<void> {
  return initFastFinalityRateLimit(options, command, 'burnmint-token-pool');
}

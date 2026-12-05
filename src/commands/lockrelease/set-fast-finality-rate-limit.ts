import type { CommandContext, FastFinalityRateLimitOptions } from '../../types/command.js';
import { setFastFinalityRateLimit } from '../shared/fast-finality-rate-limit.js';

/**
 * Set fast-finality rate limit command for lockrelease-token-pool
 */
export async function setFastFinalityRateLimitCommand(
  options: FastFinalityRateLimitOptions,
  command: CommandContext
): Promise<void> {
  return setFastFinalityRateLimit(options, command, 'lockrelease-token-pool');
}

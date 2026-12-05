import type { CommandContext, DeleteFastFinalityRateLimitOptions } from '../../types/command.js';
import { deleteFastFinalityRateLimit } from '../shared/fast-finality-rate-limit.js';

/**
 * Delete fast-finality rate limit command for lockrelease-token-pool
 */
export async function deleteFastFinalityRateLimitCommand(
  options: DeleteFastFinalityRateLimitOptions,
  command: CommandContext
): Promise<void> {
  return deleteFastFinalityRateLimit(options, command, 'lockrelease-token-pool');
}

import { RouterGetTokenAdminRegistryArgsSchema } from '../../types/index.js';
import { validateArgs } from '../../utils/validation.js';
import { createChildLogger, logger } from '../../utils/logger.js';
import { emitJson, stateEnvelope, toJsonSafe } from '../../utils/json-output.js';
import { getManager } from '../../sdk/manager.js';
import { isPoolStateNotFound } from '../../sdk/fallback.js';
import type { CommandContext, GetTokenAdminRegistryOptions } from '../../types/command.js';
import { createConnection } from '../../utils/connection.js';
import { deriveTokenAdminRegistryPda } from '../../programs/router/token-admin-registry-v2.js';

/** String-typed registry config, as returned by the SDK's getTokenAdminRegistry. */
type StringRegistryConfig = {
  administrator: string;
  pendingAdministrator?: string;
  tokenPool?: string;
  mint: string;
  lookupTable?: string;
  writableIndexes: number[];
  supportsAutoDerivation: boolean;
  accountResolution: string;
  interfaceVersion: number;
};

/**
 * Router get-token-admin-registry: reads a token's TokenAdminRegistry — administrator, pending
 * administrator, pool lookup table, and the CCIP 2.0 fields (pool interface version, account
 * resolution).
 */
export async function getTokenAdminRegistryCommand(
  options: GetTokenAdminRegistryOptions,
  command: CommandContext
): Promise<void> {
  const cmdLogger = createChildLogger(logger, { command: 'router.get-token-admin-registry' });
  try {
    const globalOptions = command.parent?.parent?.opts() || command.parent?.opts() || {};

    const parsed = validateArgs(RouterGetTokenAdminRegistryArgsSchema, {
      programId: options.programId,
      mint: options.mint,
      rpcUrl: globalOptions.resolvedRpcUrl!,
    });
    if (!parsed.success) {
      console.error(`❌ Invalid arguments: ${parsed.errors.join(', ')}`);
      process.exit(1);
    }
    const { programId, mint, rpcUrl } = parsed.data;
    const rpc = rpcUrl ?? (globalOptions.resolvedRpcUrl as string);

    const [registryPda] = deriveTokenAdminRegistryPda(programId, mint);

    console.log('🔍 Reading TokenAdminRegistry...');
    console.log(`   RPC URL: ${rpc}`);
    console.log(`   Router: ${programId.toString()}`);
    console.log(`   Mint: ${mint.toString()}`);
    console.log(`   Registry PDA: ${registryPda.toString()}`);

    // Read through the SDK's getTokenAdminRegistry, which resolves the router and decodes the
    // registry with its IDL coder; fall back to reporting the account's absence directly when
    // the SDK cannot resolve (token not registered).
    const readRegistry = async (): Promise<StringRegistryConfig | null> => {
      const manager = await getManager(rpc as string);
      try {
        return (await manager.getTokenAdminRegistry({
          address: programId.toBase58(),
          tokenAddress: mint.toBase58(),
        })) as StringRegistryConfig;
      } catch (error) {
        if (!isPoolStateNotFound(error) && !/not configured|not registered/i.test(String(error))) {
          throw error;
        }
        const connection = createConnection(rpc as string);
        const account = await connection.getAccountInfo(registryPda);
        if (!account) return null;
        throw error; // account exists but the SDK refused — surface the SDK's error
      }
    };
    const registry = await readRegistry();

    console.log('');
    if (!registry) {
      console.log('ℹ️  No TokenAdminRegistry for this mint (not registered with the Router)');
      console.log('💡 Run owner-propose-administrator + accept-admin-role to register it.');
    } else {
      console.log('✅ TokenAdminRegistry found');
    }
    console.log('');

    if (globalOptions.json) {
      emitJson(
        stateEnvelope({
          kind: 'token-admin-registry',
          globalOptions,
          data: {
            programId: programId.toString(),
            registryPda: registryPda.toString(),
            registry: registry ? toJsonSafe(registry) : null,
          },
        })
      );
    } else if (registry) {
      console.log('📊 Token Admin Registry');
      console.log('');
      console.log('Token Administration:');
      console.log(`  Administrator:        ${registry.administrator}`);
      console.log(`  Pending Administrator: ${registry.pendingAdministrator ?? 'None'}`);
      console.log('');
      console.log('Pool Configuration:');
      console.log(`  Pool Lookup Table:    ${registry.lookupTable ?? 'None (not set)'}`);
      console.log(
        `  Writable Indexes:     ${registry.writableIndexes.length ? registry.writableIndexes.join(', ') : 'None'}`
      );
      console.log('');
      console.log('CCIP 2.0:');
      console.log(
        `  Interface Version:    ${registry.interfaceVersion} (${registry.interfaceVersion === 2 ? 'CCIP 2.0' : 'CCIP 1.6-compatible'})`
      );
      console.log(`  Account Resolution:   ${registry.accountResolution}`);
      console.log(`  Auto Derivation:      ${registry.supportsAutoDerivation}`);
    }

    cmdLogger.info('get-token-admin-registry command completed successfully');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    cmdLogger.error({ error: message }, 'get-token-admin-registry failed');
    console.error(`❌ ${message}`);
    process.exit(1);
  }
}

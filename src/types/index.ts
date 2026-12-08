import { PublicKey } from '@solana/web3.js';
import { z } from 'zod';
export type { Idl } from '@coral-xyz/anchor';

// CLI command argument schemas (before validation)
export const AcceptOwnershipArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

// Base initialize pool schema (shared by all token pool types)
export const BaseInitializePoolArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

// Burnmint initialize pool (uses base schema)
export const BurnmintInitializePoolArgsSchema = BaseInitializePoolArgsSchema;

// Lockrelease initialize pool (uses base schema)
export const LockreleaseInitializePoolArgsSchema = BaseInitializePoolArgsSchema;

// create-token-account: same args as initialize-pool (programId, mint, authority)
export const CreateTokenAccountArgsSchema = BaseInitializePoolArgsSchema;

export const TransferOwnershipArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  proposedOwner: z.string().transform(val => new PublicKey(val)),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const SetRateLimitAdminArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  newRateLimitAdmin: z.string().transform(val => new PublicKey(val)),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const GetStateArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const InspectTokenArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)), // router program
  mint: z.string().transform(val => new PublicKey(val)),
  poolProgramId: z.string().transform(val => new PublicKey(val)),
  feeQuoterProgramId: z
    .string()
    .transform(val => new PublicKey(val))
    .optional(),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const GetChainConfigArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  remoteChainSelector: z.string().transform(val => {
    const num = BigInt(val);
    if (num < 0) throw new Error('Remote chain selector must be non-negative');
    return num;
  }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const SetChainRateLimitArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  remoteChainSelector: z.string().transform(val => {
    const num = BigInt(val);
    if (num < 0) throw new Error('Remote chain selector must be non-negative');
    return num;
  }),
  inboundEnabled: z.string().transform(val => {
    if (val.toLowerCase() === 'true') return true;
    if (val.toLowerCase() === 'false') return false;
    throw new Error('inboundEnabled must be "true" or "false"');
  }),
  inboundCapacity: z.string().transform(val => {
    const num = BigInt(val);
    if (num < 0) throw new Error('Inbound capacity must be non-negative');
    return num;
  }),
  inboundRate: z.string().transform(val => {
    const num = BigInt(val);
    if (num < 0) throw new Error('Inbound rate must be non-negative');
    return num;
  }),
  outboundEnabled: z.string().transform(val => {
    if (val.toLowerCase() === 'true') return true;
    if (val.toLowerCase() === 'false') return false;
    throw new Error('outboundEnabled must be "true" or "false"');
  }),
  outboundCapacity: z.string().transform(val => {
    const num = BigInt(val);
    if (num < 0) throw new Error('Outbound capacity must be non-negative');
    return num;
  }),
  outboundRate: z.string().transform(val => {
    const num = BigInt(val);
    if (num < 0) throw new Error('Outbound rate must be non-negative');
    return num;
  }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const InitChainRemoteConfigArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  remoteChainSelector: z.string().transform(val => {
    const num = BigInt(val);
    if (num < 0) throw new Error('Remote chain selector must be non-negative');
    return num;
  }),
  poolAddresses: z.string().transform(val => {
    try {
      const addresses = JSON.parse(val);
      if (!Array.isArray(addresses)) throw new Error('Pool addresses must be an array');
      // Normalize: accept 0x-prefixed or hex; ensure strings
      return addresses.map((a: unknown) => {
        if (typeof a !== 'string') throw new Error('Pool address must be a string');
        return a;
      });
    } catch (e) {
      throw new Error(
        `Invalid JSON for pool addresses: ${e instanceof Error ? e.message : String(e)}`
      );
    }
  }),
  tokenAddress: z
    .string()
    .refine(
      v => /^(0x)?[0-9a-fA-F]+$/.test(v),
      'Token address must be hex (optionally 0x-prefixed)'
    )
    .transform(v => (v.startsWith('0x') ? v.slice(2) : v)),
  decimals: z.string().transform(val => {
    const num = parseInt(val, 10);
    if (isNaN(num) || num < 0 || num > 255) throw new Error('Decimals must be between 0 and 255');
    return num;
  }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const EditChainRemoteConfigArgsSchema = InitChainRemoteConfigArgsSchema;

export const AppendRemotePoolAddressesArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  remoteChainSelector: z.string().transform(val => {
    const num = BigInt(val);
    if (num < 0) throw new Error('Remote chain selector must be non-negative');
    return num;
  }),
  addresses: z.string().transform(val => {
    try {
      const addresses = JSON.parse(val);
      if (!Array.isArray(addresses)) throw new Error('Addresses must be an array');
      return addresses.map((a: unknown) => {
        if (typeof a !== 'string') throw new Error('Address must be a string');
        return a;
      });
    } catch (e) {
      throw new Error(`Invalid JSON for addresses: ${e instanceof Error ? e.message : String(e)}`);
    }
  }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const ProvideLiquidityArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  amount: z.string().transform(val => {
    const num = BigInt(val);
    if (num <= 0) throw new Error('Amount must be positive');
    return num;
  }),
  /** Prepend the SPL Approve so the delegation cannot be consumed or replaced before the transfer. */
  autoApprove: z.boolean().optional().default(false),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const WithdrawLiquidityArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  amount: z.string().transform(val => {
    const num = BigInt(val);
    if (num <= 0) throw new Error('Amount must be positive');
    return num;
  }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const SetRebalancerArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  rebalancer: z.string().transform(val => new PublicKey(val)),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const SetCanAcceptLiquidityArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  allow: z.string().transform(val => {
    if (val === 'true') return true;
    if (val === 'false') return false;
    throw new Error('Allow must be "true" or "false"');
  }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const ApproveArgsSchema = z.object({
  mint: z.string().transform(val => new PublicKey(val)),
  tokenAccount: z
    .string()
    .optional()
    .transform(val => (val ? new PublicKey(val) : undefined)),
  delegate: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  amount: z.string().transform(val => BigInt(val)),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const DeleteChainConfigArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  remoteChainSelector: z.string().transform(val => {
    const num = BigInt(val);
    if (num < 0) throw new Error('Remote chain selector must be non-negative');
    return num;
  }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const ConfigureAllowListArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  add: z.string().transform(val => {
    try {
      const addresses = JSON.parse(val);
      if (!Array.isArray(addresses)) throw new Error('Add must be an array');
      return addresses.map(addr => new PublicKey(addr));
    } catch (e) {
      throw new Error(
        `Invalid JSON for add addresses: ${e instanceof Error ? e.message : String(e)}`
      );
    }
  }),
  enabled: z.string().transform(val => {
    if (val.toLowerCase() === 'true') return true;
    if (val.toLowerCase() === 'false') return false;
    throw new Error('enabled must be "true" or "false"');
  }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const RemoveFromAllowListArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  remove: z.string().transform(val => {
    try {
      const addresses = JSON.parse(val);
      if (!Array.isArray(addresses)) throw new Error('Remove must be an array');
      return addresses.map(addr => new PublicKey(addr));
    } catch (e) {
      throw new Error(
        `Invalid JSON for remove addresses: ${e instanceof Error ? e.message : String(e)}`
      );
    }
  }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

// ── CCIP 2.0 token pool schemas ─────────────────────────────────────────────
//
// init/edit-chain-config-v2 write one ChainConfigV2 PDA holding three sections: allowed
// finality, token transfer fees, and CCV lists. Each section is opt-in per invocation: the
// section's flags must be present for it to be written; omitted sections keep their current
// on-chain value on edit (and default on init). This mirrors the SDK's edit semantics, where
// passing a section replaces it in full and omitting it keeps the lane's current value.

/** Parse a JSON array of base58 public keys into PublicKey[]. */
const pubkeyArray = (label: string) =>
  z.string().transform(val => {
    try {
      const items = JSON.parse(val);
      if (!Array.isArray(items)) throw new Error(`${label} must be a JSON array`);
      return items.map((addr: string) => new PublicKey(addr));
    } catch (e) {
      throw new Error(`Invalid JSON for ${label}: ${e instanceof Error ? e.message : String(e)}`);
    }
  });

const boolFlag = (label: string) =>
  z.string().transform(val => {
    if (val.toLowerCase() === 'true') return true;
    if (val.toLowerCase() === 'false') return false;
    throw new Error(`${label} must be "true" or "false"`);
  });

const u64Flag = (label: string) =>
  z.string().transform(val => {
    const num = BigInt(val);
    if (num < 0) throw new Error(`${label} must be non-negative`);
    return num;
  });

const u32Flag = (label: string) =>
  z.string().transform(val => {
    const num = Number(val);
    if (!Number.isInteger(num) || num < 0 || num > 0xffff_ffff) {
      throw new Error(`${label} must be an integer between 0 and 4294967295`);
    }
    return num;
  });

const u16Flag = (label: string) =>
  z.string().transform(val => {
    const num = Number(val);
    if (!Number.isInteger(num) || num < 0 || num > 0xffff) {
      throw new Error(`${label} must be an integer between 0 and 65535`);
    }
    return num;
  });

export const InitChainConfigV2ArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  remoteChainSelector: u64Flag('Remote chain selector'),
  // Finality section (optional): block depth 1-65535 allows FTF from that depth; allowSafe
  // additionally allows the `safe` head. Omitted = WAIT_FOR_FINALITY (full finality only).
  blockDepth: u16Flag('Block depth').optional(),
  allowSafe: boolFlag('Allow safe').optional(),
  // Fee section (optional): all fields required together when enabled.
  feeEnabled: boolFlag('Fee enabled').optional(),
  destGasOverhead: u32Flag('Destination gas overhead').optional(),
  destBytesOverhead: u32Flag('Destination bytes overhead').optional(),
  finalityFeeUsdCents: u32Flag('Finality fee (USD cents)').optional(),
  fastFinalityFeeUsdCents: u32Flag('Fast finality fee (USD cents)').optional(),
  finalityBpsFee: u16Flag('Finality BPS fee').optional(),
  fastFinalityBpsFee: u16Flag('Fast finality BPS fee').optional(),
  // CCV section (optional): threshold lists require a non-empty base list and a positive
  // threshold amount.
  outboundCcvs: pubkeyArray('Outbound CCVs').optional(),
  thresholdOutboundCcvs: pubkeyArray('Threshold outbound CCVs').optional(),
  inboundCcvs: pubkeyArray('Inbound CCVs').optional(),
  thresholdInboundCcvs: pubkeyArray('Threshold inbound CCVs').optional(),
  ccvThresholdAmount: u64Flag('CCV threshold amount').optional(),
  rpcUrl: z.string().optional(),
});

export const EditChainConfigV2ArgsSchema = InitChainConfigV2ArgsSchema;

export const GetChainConfigV2ArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  remoteChainSelector: u64Flag('Remote chain selector'),
  rpcUrl: z.string().optional(),
});

export const InitChainConfigOverrideArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  remoteChainSelector: u64Flag('Remote chain selector'),
  inboundEnabled: boolFlag('Inbound enabled'),
  inboundCapacity: u64Flag('Inbound capacity'),
  inboundRate: u64Flag('Inbound rate'),
  outboundEnabled: boolFlag('Outbound enabled'),
  outboundCapacity: u64Flag('Outbound capacity'),
  outboundRate: u64Flag('Outbound rate'),
  rpcUrl: z.string().optional(),
});

export const SetChainConfigOverrideRateLimitArgsSchema = InitChainConfigOverrideArgsSchema;

export const DeleteChainConfigOverrideArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  remoteChainSelector: u64Flag('Remote chain selector'),
  rpcUrl: z.string().optional(),
});

export const WithdrawFeeTokensArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  /** Mint of the fee token to withdraw (e.g. LINK, wrapped SOL, or the pool's own mint). */
  feeTokenMint: z.string().transform(val => new PublicKey(val)),
  /** Wallet or vault whose ATA receives the fees. */
  recipient: z.string().transform(val => new PublicKey(val)),
  /** Amount in fee-token base units; omit to withdraw the whole balance. */
  amount: u64Flag('Amount').optional(),
  rpcUrl: z.string().optional(),
});

// Router CLI argument schemas
export const RouterOwnerProposeAdministratorArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  tokenAdminRegistryAdmin: z.string().transform(val => new PublicKey(val)),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const RouterOwnerOverridePendingAdministratorArgsSchema =
  RouterOwnerProposeAdministratorArgsSchema;

export const RouterAcceptAdminRoleArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const RouterTransferAdminRoleArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  newAdmin: z.string().transform(val => new PublicKey(val)),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const RouterSetPoolArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  poolLookupTable: z.string().transform(val => new PublicKey(val)),
  writableIndexes: z.string().transform(val => {
    try {
      const parsed = JSON.parse(val);
      if (!Array.isArray(parsed)) throw new Error('Writable indexes must be a JSON array');
      const nums = parsed.map((n: unknown) => {
        const num = Number(n);
        if (!Number.isInteger(num) || num < 0 || num > 255) {
          throw new Error('Each writable index must be an integer between 0 and 255');
        }
        return num;
      });
      return nums as number[];
    } catch (e) {
      throw new Error(
        `Invalid JSON for writable indexes: ${e instanceof Error ? e.message : String(e)}`
      );
    }
  }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const RouterSetPoolInterfaceImplementationArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  /** 1 = CCIP 1.6-compatible pool interface, 2 = CCIP 2.0 pool interface. */
  interfaceVersion: z.string().transform(val => {
    const num = Number(val);
    if (num !== 1 && num !== 2) throw new Error('Interface version must be 1 or 2');
    return num as 1 | 2;
  }),
  /**
   * How the Router resolves the pool's accounts. Optional: defaults to the only resolution the
   * Router accepts for the interface version (NoResolution for 1, WithoutExtendedLookupTable
   * for 2).
   */
  accountResolution: z
    .string()
    .transform(val => {
      const allowed = ['NoResolution', 'Standard', 'WithoutExtendedLookupTable'] as const;
      if (!(allowed as readonly string[]).includes(val)) {
        throw new Error(`Account resolution must be one of ${allowed.join(', ')} (got "${val}")`);
      }
      return val as (typeof allowed)[number];
    })
    .optional(),
  rpcUrl: z.string().optional(),
});

export const RouterUpgradeTokenAdminRegistryArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  /** Signer paying for the registry account's growth; anyone may upgrade. */
  authority: z.string().transform(val => new PublicKey(val)),
  rpcUrl: z.string().optional(),
});

export const RouterGetTokenAdminRegistryArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  rpcUrl: z.string().optional(),
});

// Router ALT creation
export const RouterCreateLookupTableArgsSchema = z.object({
  programId: z.string().transform(val => new PublicKey(val)), // router program id
  feeQuoterProgramId: z.string().transform(val => new PublicKey(val)),
  poolProgramId: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  authority: z.string().transform(val => new PublicKey(val)),
  additionalAddresses: z
    .string()
    .optional()
    .transform(val => {
      if (!val) return [] as PublicKey[];
      try {
        const parsed = JSON.parse(val);
        if (!Array.isArray(parsed)) throw new Error('Must be a JSON array');
        return parsed.map((a: unknown) => new PublicKey(String(a)));
      } catch (e) {
        throw new Error(
          `Invalid JSON for additional addresses: ${e instanceof Error ? e.message : String(e)}`
        );
      }
    }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

// Router ALT append
export const RouterAppendToLookupTableArgsSchema = z
  .object({
    lookupTableAddress: z.string().transform(val => new PublicKey(val)),
    authority: z.string().transform(val => new PublicKey(val)),
    // Optional CCIP program parameters for auto-deriving base addresses
    programId: z
      .string()
      .transform(val => new PublicKey(val))
      .optional(),
    feeQuoterProgramId: z
      .string()
      .transform(val => new PublicKey(val))
      .optional(),
    poolProgramId: z
      .string()
      .transform(val => new PublicKey(val))
      .optional(),
    mint: z
      .string()
      .transform(val => new PublicKey(val))
      .optional(),
    // Manual addresses (can be combined with CCIP auto-derivation)
    additionalAddresses: z
      .string()
      .optional()
      .default('[]')
      .transform(val => {
        if (!val || val === '[]') return [] as PublicKey[];
        try {
          const parsed = JSON.parse(val);
          if (!Array.isArray(parsed)) throw new Error('Must be a JSON array');
          return parsed.map((a: unknown) => new PublicKey(String(a)));
        } catch (e) {
          throw new Error(
            `Invalid JSON for additional addresses: ${e instanceof Error ? e.message : String(e)}`
          );
        }
      }),
    rpcUrl: z
      .string()
      .refine(
        val => {
          try {
            new URL(val);
            return true;
          } catch {
            return false;
          }
        },
        { message: 'Invalid URL format' }
      )
      .optional(),
  })
  .refine(
    data => {
      // At least one address source must be provided
      const hasCcipParams =
        data.programId && data.feeQuoterProgramId && data.poolProgramId && data.mint;
      const hasManualAddresses = data.additionalAddresses.length > 0;
      return hasCcipParams || hasManualAddresses;
    },
    {
      message:
        'Must provide either CCIP program parameters (program-id, fee-quoter-program-id, pool-program-id, mint) or additional-addresses',
    }
  )
  .refine(
    data => {
      // If any CCIP param is provided, all must be provided
      const ccipParams = [data.programId, data.feeQuoterProgramId, data.poolProgramId, data.mint];
      const providedCount = ccipParams.filter(p => p !== undefined).length;
      return providedCount === 0 || providedCount === 4;
    },
    {
      message:
        'If providing CCIP parameters, all four must be specified: program-id, fee-quoter-program-id, pool-program-id, mint',
    }
  );

// ALT creation companion script arguments
export const CreateAltArgsSchema = z.object({
  keypair: z.string(), // File path to keypair, not PublicKey
  authority: z.string().transform(val => new PublicKey(val)),
  env: z.enum(['mainnet', 'devnet', 'testnet', 'localhost']),
  rpcUrl: z.string().refine(
    val => {
      try {
        new URL(val);
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Invalid URL format' }
  ),
});

// Simple options for transaction building and simulation (no execution)
export interface TransactionOptions {
  rpcUrl: string;
}

// Generated transaction output
export interface GeneratedTransaction {
  instruction: string; // Instruction name
  base58: string; // BS58 encoded transaction
  base64: string; // Base64 encoded transaction
  hex: string; // Hex encoded transaction
  accounts: {
    pubkey: string;
    isSigner: boolean;
    isWritable: boolean;
  }[];
  details: {
    /** First instruction's program. See `instructions` when the transaction carries several. */
    programId: string;
    /** First instruction's data, hex. See `instructions` for the rest. */
    instructionData: string;
    /** Every instruction in the transaction, in order. */
    instructions: {
      programId: string;
      data: string;
      accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
    }[];
    signers: string[];
    writableAccounts: string[];
    readOnlyAccounts: string[];
    feePayer: string;
    accountSummary: {
      total: number;
      signers: number;
      writable: number;
      readOnly: number;
    };
  };
  metadata: {
    generatedAt: string;
    computeUnits?: number;
    simulationSuccess?: boolean;
    simulationError?: string;
  };
}

// Logger configuration
export interface LoggerConfig {
  level?: 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';
  pretty?: boolean;
  destination?: string;
}

// SPL Token schemas
export const SplMintArgsSchema = z.object({
  authority: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  recipient: z.string().transform(val => new PublicKey(val)),
  amount: z.string().transform(val => {
    const num = BigInt(val);
    if (num < 0n) throw new Error('Amount must be non-negative');
    return num;
  }),
  multisig: z
    .string()
    .optional()
    .transform(val => (val ? new PublicKey(val) : undefined)),
  multisigSigners: z
    .string()
    .optional()
    .transform(val => {
      if (!val) return undefined;
      try {
        const parsed = JSON.parse(val);
        if (!Array.isArray(parsed)) throw new Error('Must be a JSON array');
        return parsed.map((a: unknown) => new PublicKey(String(a)));
      } catch (e) {
        throw new Error(
          `Invalid JSON for multisig signers: ${e instanceof Error ? e.message : String(e)}`
        );
      }
    }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const SplCreateMultisigArgsSchema = z
  .object({
    authority: z.string().transform(val => new PublicKey(val)),
    seed: z.string(),
    mint: z.string().transform(val => new PublicKey(val)),
    signers: z.string().transform(val => {
      try {
        const parsed = JSON.parse(val);
        if (!Array.isArray(parsed)) throw new Error('Must be a JSON array');
        return parsed.map((a: unknown) => new PublicKey(String(a)));
      } catch (e) {
        throw new Error(`Invalid JSON for signers: ${e instanceof Error ? e.message : String(e)}`);
      }
    }),
    threshold: z.string().transform(val => {
      const n = parseInt(val, 10);
      if (!Number.isInteger(n) || n <= 0) throw new Error('Threshold must be a positive integer');
      return n;
    }),
    rpcUrl: z
      .string()
      .refine(
        val => {
          try {
            new URL(val);
            return true;
          } catch {
            return false;
          }
        },
        { message: 'Invalid URL format' }
      )
      .optional(),
  })
  // The token program validates n and m independently and never checks m <= n, so a multisig with
  // threshold > signers initializes successfully and is then permanently unusable: validate_owner
  // requires at least `threshold` signatures and only `signers.length` accounts can ever sign.
  // SPL multisigs are immutable, so this cannot be corrected afterwards.
  .refine(d => d.threshold <= d.signers.length, {
    message:
      'Threshold cannot exceed the number of signers: the multisig would be permanently unusable and SPL multisigs cannot be changed after creation',
    path: ['threshold'],
  })
  // MAX_SIGNERS in the token program.
  .refine(d => d.signers.length >= 1 && d.signers.length <= 11, {
    message: 'An SPL multisig must have between 1 and 11 signers',
    path: ['signers'],
  });

export const SplTransferMintAuthorityArgsSchema = z.object({
  authority: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  newMintAuthority: z.string().transform(val => new PublicKey(val)),
  multisig: z
    .string()
    .optional()
    .transform(val => (val ? new PublicKey(val) : undefined)),
  multisigSigners: z
    .string()
    .optional()
    .transform(val => {
      if (!val) return undefined;
      try {
        const parsed = JSON.parse(val);
        if (!Array.isArray(parsed)) throw new Error('Must be a JSON array');
        return parsed.map((a: unknown) => new PublicKey(String(a)));
      } catch (e) {
        throw new Error(
          `Invalid JSON for multisig signers: ${e instanceof Error ? e.message : String(e)}`
        );
      }
    }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const SplTransferFreezeAuthorityArgsSchema = z.object({
  authority: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  newFreezeAuthority: z.string().transform(val => new PublicKey(val)),
  multisig: z
    .string()
    .optional()
    .transform(val => (val ? new PublicKey(val) : undefined)),
  multisigSigners: z
    .string()
    .optional()
    .transform(val => {
      if (!val) return undefined;
      try {
        const parsed = JSON.parse(val);
        if (!Array.isArray(parsed)) throw new Error('Must be a JSON array');
        return parsed.map((a: unknown) => new PublicKey(String(a)));
      } catch (e) {
        throw new Error(
          `Invalid JSON for multisig signers: ${e instanceof Error ? e.message : String(e)}`
        );
      }
    }),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

export const SplUpdateMetadataAuthorityArgsSchema = z.object({
  authority: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  metadataAccount: z
    .string()
    .optional()
    .transform(val => (val ? new PublicKey(val) : undefined)),
  newAuthority: z
    .string()
    .optional()
    .transform(val => (val ? new PublicKey(val) : null)),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

// Metaplex (mpl-token-metadata) update authority
export const MetaplexUpdateAuthorityArgsSchema = z.object({
  authority: z.string().transform(val => new PublicKey(val)),
  mint: z.string().transform(val => new PublicKey(val)),
  newAuthority: z.string().transform(val => new PublicKey(val)),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

// Create mint schema
export const CreateMintArgsSchema = z.object({
  authority: z.string().transform(val => new PublicKey(val)),
  decimals: z.number().int().min(0).max(255),
  tokenProgram: z.enum(['spl-token', 'token-2022']).default('spl-token'),
  withMetaplex: z.boolean().default(false),
  // Where the metadata lives. 'metaplex' writes a separate Metaplex PDA (any token program);
  // 'token-2022' embeds it in the mint via the TokenMetadata extension (Token-2022 only).
  metadata: z.enum(['none', 'metaplex', 'token-2022']).optional(),
  name: z.string().max(32).optional(),
  symbol: z.string().max(10).optional(),
  uri: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
  initialSupply: z
    .string()
    .transform(val => BigInt(val))
    .optional(),
  recipient: z
    .string()
    .transform(val => new PublicKey(val))
    .optional(),
  rpcUrl: z
    .string()
    .refine(
      val => {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid URL format' }
    )
    .optional(),
});

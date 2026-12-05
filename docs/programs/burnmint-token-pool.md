---
type: reference
title: Burnmint Token Pool
---

# Burnmint Token Pool

CLI command `burnmint-token-pool` (alias `bm`) · Source `src/commands/burnmint/`,
`src/programs/burnmint-token-pool/`.
Flags and usage: [commands reference](../commands/index.md). Accounts:
[PDA derivation](../concepts/pda-derivation.md). Data bytes: [encoding](../concepts/encoding.md).
Used by: [burnmint production multisig workflow](../workflows/burnmint-production-multisig.md).

**Burn-and-mint** pool: burns tokens on the source chain, mints on the destination. The pool's
mint authority is typically an SPL multisig containing the Pool Signer PDA, so CCIP can mint
autonomously.

## Instructions

| CLI `--instruction` | IDL name (snake) | Data bytes | Accounts |
| --- | --- | --- | --- |
| `initialize-pool` | `initialize` | none | State[w], Mint, Authority[s,w], System, Program, ProgramData, GlobalConfig |
| `create-token-account` | (SPL ATA program) | — | ATA-create for owner = Pool Signer PDA; idempotent; token program auto-detected. `createTokenAccountCommand` (shared) |
| `accept-ownership` | `accept_ownership` | none | State[w], Mint, Authority[s] |
| `transfer-ownership` | `transfer_ownership` | proposedOwner(32) | State[w], Mint, Authority[s] |
| `set-rate-limit-admin` | `set_rate_limit_admin` | mint(32)+newAdmin(32) | State[w], Authority[s,w] |
| `init-chain-remote-config` | `init_chain_remote_config` | selector+mint+Vec\<RemoteAddr\>+tokenAddr+decimals | State[r], ChainConfig[w], Authority[s,w], System |
| `edit-chain-remote-config` | `edit_chain_remote_config` | same as init | State[r], ChainConfig[w], Authority[s,w], System |
| `append-remote-pool-addresses` | `append_remote_pool_addresses` | selector+mint+Vec\<RemoteAddr\> | State[r], ChainConfig[w], Authority[s,w], System |
| `delete-chain-config` | `delete_chain_config` | selector(8)+mint(32) | State[r], ChainConfig[w], Authority[s,w] |
| `set-chain-rate-limit` | `set_chain_rate_limit` | selector + mint + inbound/outbound `{enabled, capacity, rate}` (74 bytes) | State[r], ChainConfig[w], Authority[s,w] |
| `configure-allow-list` | `configure_allow_list` | Vec\<Pubkey\>+bool | State[w], Mint, Authority[s,w], System |
| `remove-from-allow-list` | `remove_from_allow_list` | Vec\<Pubkey\> | State[w], Mint, Authority[s,w], System |
| `get-state` | (read-only) | — | derives State PDA, deserializes ([account deserialization](../reference/account-deserialization.md)) |
| `get-chain-config` | (read-only) | — | derives ChainConfig PDA, deserializes |

### CCIP 2.0 instructions

On Solana, the 2.0 lane config — allowed finality, token transfer fees, and the pool's required
CCV lists — is **one instruction** writing one `ChainConfigV2` PDA (seed
`["ccip_tokenpool_chainconfig_2_0", u64LE(selector), mint]`), not the EVM's three separate
scripts; there is no AdvancedPoolHooks or PolicyEngine on Solana. Sections are opt-in per flag
group; `edit-` keeps omitted sections at their current on-chain value.

| CLI `--instruction` | IDL name | Data bytes | Accounts |
| --- | --- | --- | --- |
| `init-chain-config-v2` | `init_chain_config_v2` | SetChainConfigV2Params (mint+selector+finality+feeConfig+ccvConfig) | State[r], ChainConfigV2[w], Authority[s,w], System, Mint, FeeVault, FeeVaultATA[w], TokenProgram, ATATokenProgram, EventAuthority, Program |
| `edit-chain-config-v2` | `edit_chain_config_v2` | same as init | State[r], ChainConfigV2[w], Authority[s,w], System, EventAuthority, Program |
| `get-chain-config-v2` | (read-only) | — | derives ChainConfigV2 + FTF override PDAs, decodes via the SDK IDL coder; missing accounts report defaults |
| `init-fast-finality-rate-limit` | `init_chain_config_override` | selector+mint+overrideType+inbound/outbound `{enabled, capacity, rate}` | State[r], ChainConfigOverride[w], Authority[s,w], System, EventAuthority, Program |
| `set-fast-finality-rate-limit` | `set_chain_config_override_rate_limit` | same as init | State[r], ChainConfigOverride[w], Authority[s], EventAuthority, Program |
| `delete-fast-finality-rate-limit` | `delete_chain_config_override` | selector+mint+overrideType | State[r], ChainConfigOverride[w], Authority[s,w], EventAuthority, Program |
| `withdraw-fee-tokens` | `withdraw_fee_tokens` | Option\<u64\> amount | State[r], Mint, FeeVault, FeeVaultATA[w], RecipientATA[w], FeeTokenMint, FeeTokenProgram, Authority[s] |

2.0 encoders + PDA derivations: `src/programs/shared/chain-config-v2.ts` (local fallback for the
SDK-first handlers). The 2.0 IDL is `src/programs/burnmint-token-pool/idl-2.0.json` (v2.1.0),
stored in parallel with the 1.6-era `idl.json`.

Builder: `src/programs/burnmint-token-pool/instructions.ts` (`InstructionBuilder`).
Account metas: `src/programs/burnmint-token-pool/accounts.ts` (`AccountDerivation` +
`BurnmintTokenPoolAccounts`).
Handlers: shared, in `src/commands/shared/*` (dispatch on `programType === 'burnmint-token-pool'`).

### Not exposed on purpose

The program also has `transfer_mint_authority_to_multisig` and
`transfer_mint_authority_to_pda_signer`, which a token issuer cannot use: both require the signer
to be the **pool program's upgrade authority**
(`program_data.upgrade_authority_address == authority`, commented in the Rust as "only allowed by
program upgrade authority as it is a critical operation"). That is whoever deployed the pool
program, not the pool owner or the mint authority. Move a mint authority with
[`spl-token transfer-mint-authority`](spl-token.md) instead.

## Key facts

- Pool **State PDA** seed `["ccip_tokenpool_config", mint]`; **Pool Signer PDA** seed
  `["ccip_tokenpool_signer", mint]` (not in the init-tx accounts — derive separately via
  `utils --instruction derive-accounts`).
- Rate limit amounts are in **smallest local (Solana) token units**.
- `init-chain-remote-config` must run **before** `set-chain-rate-limit`; pool addresses must be
  **empty** at init, then added via `edit-` / `append-`.
- The CCIP 2.0 commands require a **2.0 pool program** (a pre-2.0 program rejects them). A lane
  without a `ChainConfigV2` runs on defaults: full finality only, no pool fees, no pool CCVs;
  FTF transfers without an override use the standard rate limits.
- Shared with [lockrelease-token-pool](lockrelease-token-pool.md) — identical for all instructions
  above, including the 2.0 set.

See also: [gotchas](../gotchas/index.md), [glossary](../reference/glossary.md).

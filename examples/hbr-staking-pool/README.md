# HBR Staking Pool

Anchor (Solana) program implementing a rarity-weighted NFT staking pool:

- `initialize_pool` — sets up the pool and its yield token vault.
- `set_rarity_score` — admin-only; records a trusted rarity score per NFT mint so `stake_nft` doesn't have to trust a client-supplied value.
- `fund_yield_pool` — tops up the yield vault that `claim_yield` pays out from.
- `stake_nft` — locks an NFT into the pool's vault and opens a `StakeRecord`.
- `claim_yield` — pays out yield accrued since the last claim, pro-rata by rarity score against `total_staked_value`.
- `unstake_with_penalty` — returns the NFT; forfeits a configurable percentage of unclaimed yield to `exit_fee_treasury` if unstaked before `lock_until`.
- `force_governance_sync` — updates the daily yield emission rate; restricted to a dedicated governance authority and rate-limited to one call per day.

Build with `cargo check` (or `anchor build` if the Solana BPF toolchain is installed).

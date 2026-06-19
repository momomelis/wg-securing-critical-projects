use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

const POOL_SEED: &[u8] = b"pool";
const RARITY_SEED: &[u8] = b"rarity";
const STAKE_SEED: &[u8] = b"stake";
const BPS_DENOMINATOR: u64 = 10_000;
const SECONDS_PER_DAY: i64 = 86_400;
const MIN_GOVERNANCE_SYNC_INTERVAL: i64 = SECONDS_PER_DAY;

#[program]
pub mod hbr_staking_pool {
    use super::*;

    pub fn initialize_pool(
        ctx: Context<InitializePool>,
        governance_authority: Pubkey,
        lock_duration: i64,
        exit_fee_bps: u16,
    ) -> Result<()> {
        require!(lock_duration > 0, StakingError::InvalidParameter);
        require!(
            exit_fee_bps as u64 <= BPS_DENOMINATOR,
            StakingError::InvalidParameter
        );

        let pool = &mut ctx.accounts.pool_state;
        pool.authority = ctx.accounts.authority.key();
        pool.governance_authority = governance_authority;
        pool.yield_mint = ctx.accounts.yield_mint.key();
        pool.total_staked_value = 0;
        pool.daily_yield_pool = 0;
        pool.exit_fee_treasury = 0;
        pool.lock_duration = lock_duration;
        pool.exit_fee_bps = exit_fee_bps;
        pool.last_governance_sync = Clock::get()?.unix_timestamp;
        pool.bump = ctx.bumps.pool_state;
        Ok(())
    }

    /// Records the rarity score for an NFT mint. Only the pool authority may
    /// call this, so stake_nft can verify a caller-supplied score against a
    /// trusted on-chain value instead of taking it on faith.
    pub fn set_rarity_score(ctx: Context<SetRarityScore>, rarity_score: u64) -> Result<()> {
        require!(rarity_score > 0, StakingError::InvalidParameter);
        let entry = &mut ctx.accounts.rarity_entry;
        entry.nft_mint = ctx.accounts.nft_mint.key();
        entry.rarity_score = rarity_score;
        entry.bump = ctx.bumps.rarity_entry;
        Ok(())
    }

    pub fn fund_yield_pool(ctx: Context<FundYieldPool>, amount: u64) -> Result<()> {
        require!(amount > 0, StakingError::InvalidParameter);

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.funder_token_account.to_account_info(),
                    to: ctx.accounts.yield_vault.to_account_info(),
                    authority: ctx.accounts.funder.to_account_info(),
                },
            ),
            amount,
        )?;

        let pool = &mut ctx.accounts.pool_state;
        pool.daily_yield_pool = pool
            .daily_yield_pool
            .checked_add(amount)
            .ok_or(StakingError::MathOverflow)?;
        Ok(())
    }

    pub fn stake_nft(ctx: Context<StakeNFT>, rarity_score: u64) -> Result<()> {
        require!(
            ctx.accounts.rarity_entry.rarity_score == rarity_score,
            StakingError::RarityMismatch
        );
        require!(
            ctx.accounts.holder_nft_account.amount == 1,
            StakingError::InvalidNftAmount
        );

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.holder_nft_account.to_account_info(),
                    to: ctx.accounts.vault_nft_account.to_account_info(),
                    authority: ctx.accounts.holder.to_account_info(),
                },
            ),
            1,
        )?;

        let now = Clock::get()?.unix_timestamp;
        let pool = &mut ctx.accounts.pool_state;
        pool.total_staked_value = pool
            .total_staked_value
            .checked_add(rarity_score)
            .ok_or(StakingError::MathOverflow)?;

        let record = &mut ctx.accounts.stake_record;
        record.holder = ctx.accounts.holder.key();
        record.nft_mint = ctx.accounts.nft_mint.key();
        record.rarity_score = rarity_score;
        record.stake_timestamp = now;
        record.last_claim_timestamp = now;
        record.accumulated_yield = 0;
        record.lock_until = now
            .checked_add(pool.lock_duration)
            .ok_or(StakingError::MathOverflow)?;
        record.bump = ctx.bumps.stake_record;

        emit!(StakeEvent {
            holder: record.holder,
            nft_mint: record.nft_mint,
            rarity_score,
            lock_until: record.lock_until,
        });
        Ok(())
    }

    pub fn claim_yield(ctx: Context<ClaimYield>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let pool = &ctx.accounts.pool_state;
        let owed = compute_pending_yield(pool, &ctx.accounts.stake_record, now)?;

        require!(owed > 0, StakingError::NothingToClaim);
        require!(
            ctx.accounts.yield_vault.amount >= owed,
            StakingError::InsufficientYieldVault
        );

        let pool_bump = pool.bump;
        let seeds: &[&[u8]] = &[POOL_SEED, &[pool_bump]];
        let signer_seeds: &[&[&[u8]]] = &[seeds];

        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.yield_vault.to_account_info(),
                    to: ctx.accounts.holder_token_account.to_account_info(),
                    authority: ctx.accounts.pool_state.to_account_info(),
                },
                signer_seeds,
            ),
            owed,
        )?;

        let record = &mut ctx.accounts.stake_record;
        record.accumulated_yield = record
            .accumulated_yield
            .checked_add(owed)
            .ok_or(StakingError::MathOverflow)?;
        record.last_claim_timestamp = now;

        emit!(ClaimEvent {
            holder: record.holder,
            nft_mint: record.nft_mint,
            amount: owed,
        });
        Ok(())
    }

    pub fn unstake_with_penalty(ctx: Context<UnstakeWithPenalty>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let pending = compute_pending_yield(&ctx.accounts.pool_state, &ctx.accounts.stake_record, now)?;
        let total_owed = ctx
            .accounts
            .stake_record
            .accumulated_yield
            .checked_add(pending)
            .ok_or(StakingError::MathOverflow)?;

        let early = now < ctx.accounts.stake_record.lock_until;
        let (payout, penalty) = if early {
            let penalty = total_owed
                .checked_mul(ctx.accounts.pool_state.exit_fee_bps as u64)
                .ok_or(StakingError::MathOverflow)?
                .checked_div(BPS_DENOMINATOR)
                .ok_or(StakingError::MathOverflow)?;
            let payout = total_owed
                .checked_sub(penalty)
                .ok_or(StakingError::MathOverflow)?;
            (payout, penalty)
        } else {
            (total_owed, 0)
        };

        let pool_bump = ctx.accounts.pool_state.bump;
        let seeds: &[&[u8]] = &[POOL_SEED, &[pool_bump]];
        let signer_seeds: &[&[&[u8]]] = &[seeds];

        if payout > 0 {
            require!(
                ctx.accounts.yield_vault.amount >= payout,
                StakingError::InsufficientYieldVault
            );
            token::transfer(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.yield_vault.to_account_info(),
                        to: ctx.accounts.holder_token_account.to_account_info(),
                        authority: ctx.accounts.pool_state.to_account_info(),
                    },
                    signer_seeds,
                ),
                payout,
            )?;
        }

        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault_nft_account.to_account_info(),
                    to: ctx.accounts.holder_nft_account.to_account_info(),
                    authority: ctx.accounts.pool_state.to_account_info(),
                },
                signer_seeds,
            ),
            1,
        )?;

        let rarity_score = ctx.accounts.stake_record.rarity_score;
        let pool = &mut ctx.accounts.pool_state;
        pool.total_staked_value = pool
            .total_staked_value
            .checked_sub(rarity_score)
            .ok_or(StakingError::MathOverflow)?;
        pool.exit_fee_treasury = pool
            .exit_fee_treasury
            .checked_add(penalty)
            .ok_or(StakingError::MathOverflow)?;

        emit!(UnstakeEvent {
            holder: ctx.accounts.stake_record.holder,
            nft_mint: ctx.accounts.stake_record.nft_mint,
            payout,
            penalty,
        });
        Ok(())
    }

    /// Reconciles the daily yield emission rate with an off-chain governance
    /// decision. Gated to a dedicated governance authority (distinct from the
    /// pool admin) and rate-limited so a compromised or malicious authority
    /// cannot rewrite the emission rate on every slot.
    pub fn force_governance_sync(
        ctx: Context<ForceGovernanceSync>,
        new_daily_yield_pool: u64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let pool = &mut ctx.accounts.pool_state;

        require!(
            now.checked_sub(pool.last_governance_sync).ok_or(StakingError::MathOverflow)?
                >= MIN_GOVERNANCE_SYNC_INTERVAL,
            StakingError::GovernanceSyncTooSoon
        );

        pool.daily_yield_pool = new_daily_yield_pool;
        pool.last_governance_sync = now;

        emit!(GovernanceSyncEvent {
            new_daily_yield_pool,
            synced_at: now,
        });
        Ok(())
    }
}

fn compute_pending_yield(pool: &PoolState, record: &StakeRecord, now: i64) -> Result<u64> {
    if pool.total_staked_value == 0 || pool.daily_yield_pool == 0 {
        return Ok(0);
    }
    let elapsed = now
        .checked_sub(record.last_claim_timestamp)
        .ok_or(StakingError::MathOverflow)?;
    if elapsed <= 0 {
        return Ok(0);
    }

    let owed = (pool.daily_yield_pool as u128)
        .checked_mul(record.rarity_score as u128)
        .ok_or(StakingError::MathOverflow)?
        .checked_mul(elapsed as u128)
        .ok_or(StakingError::MathOverflow)?
        .checked_div(pool.total_staked_value as u128)
        .ok_or(StakingError::MathOverflow)?
        .checked_div(SECONDS_PER_DAY as u128)
        .ok_or(StakingError::MathOverflow)?;

    u64::try_from(owed).map_err(|_| StakingError::MathOverflow.into())
}

#[account]
pub struct PoolState {
    pub authority: Pubkey,
    pub governance_authority: Pubkey,
    pub yield_mint: Pubkey,
    pub total_staked_value: u64,
    pub daily_yield_pool: u64,
    pub exit_fee_treasury: u64,
    pub lock_duration: i64,
    pub exit_fee_bps: u16,
    pub last_governance_sync: i64,
    pub bump: u8,
}

impl PoolState {
    pub const SIZE: usize = 8 + 32 + 32 + 32 + 8 + 8 + 8 + 8 + 2 + 8 + 1;
}

#[account]
pub struct RarityRegistryEntry {
    pub nft_mint: Pubkey,
    pub rarity_score: u64,
    pub bump: u8,
}

impl RarityRegistryEntry {
    pub const SIZE: usize = 8 + 32 + 8 + 1;
}

#[account]
pub struct StakeRecord {
    pub holder: Pubkey,
    pub nft_mint: Pubkey,
    pub rarity_score: u64,
    pub stake_timestamp: i64,
    pub last_claim_timestamp: i64,
    pub accumulated_yield: u64,
    pub lock_until: i64,
    pub bump: u8,
}

impl StakeRecord {
    pub const SIZE: usize = 8 + 32 + 32 + 8 + 8 + 8 + 8 + 8 + 1;
}

#[derive(Accounts)]
pub struct InitializePool<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = authority,
        space = PoolState::SIZE,
        seeds = [POOL_SEED],
        bump
    )]
    pub pool_state: Account<'info, PoolState>,

    pub yield_mint: Account<'info, Mint>,

    #[account(
        init,
        payer = authority,
        associated_token::mint = yield_mint,
        associated_token::authority = pool_state,
    )]
    pub yield_vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetRarityScore<'info> {
    #[account(mut, constraint = authority.key() == pool_state.authority @ StakingError::Unauthorized)]
    pub authority: Signer<'info>,

    #[account(seeds = [POOL_SEED], bump = pool_state.bump)]
    pub pool_state: Account<'info, PoolState>,

    pub nft_mint: Account<'info, Mint>,

    #[account(
        init_if_needed,
        payer = authority,
        space = RarityRegistryEntry::SIZE,
        seeds = [RARITY_SEED, nft_mint.key().as_ref()],
        bump
    )]
    pub rarity_entry: Account<'info, RarityRegistryEntry>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct FundYieldPool<'info> {
    pub funder: Signer<'info>,

    #[account(mut, seeds = [POOL_SEED], bump = pool_state.bump)]
    pub pool_state: Account<'info, PoolState>,

    pub yield_mint: Account<'info, Mint>,

    #[account(
        mut,
        constraint = funder_token_account.mint == pool_state.yield_mint @ StakingError::InvalidMint
    )]
    pub funder_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        associated_token::mint = yield_mint,
        associated_token::authority = pool_state,
    )]
    pub yield_vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct StakeNFT<'info> {
    #[account(mut)]
    pub holder: Signer<'info>,

    #[account(mut, seeds = [POOL_SEED], bump = pool_state.bump)]
    pub pool_state: Account<'info, PoolState>,

    pub nft_mint: Account<'info, Mint>,

    #[account(seeds = [RARITY_SEED, nft_mint.key().as_ref()], bump = rarity_entry.bump)]
    pub rarity_entry: Account<'info, RarityRegistryEntry>,

    #[account(
        init,
        payer = holder,
        space = StakeRecord::SIZE,
        seeds = [STAKE_SEED, holder.key().as_ref(), nft_mint.key().as_ref()],
        bump
    )]
    pub stake_record: Account<'info, StakeRecord>,

    #[account(
        mut,
        constraint = holder_nft_account.mint == nft_mint.key() @ StakingError::InvalidMint,
        constraint = holder_nft_account.owner == holder.key() @ StakingError::Unauthorized,
    )]
    pub holder_nft_account: Account<'info, TokenAccount>,

    #[account(
        init_if_needed,
        payer = holder,
        associated_token::mint = nft_mint,
        associated_token::authority = pool_state,
    )]
    pub vault_nft_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClaimYield<'info> {
    pub holder: Signer<'info>,

    #[account(seeds = [POOL_SEED], bump = pool_state.bump)]
    pub pool_state: Account<'info, PoolState>,

    #[account(
        mut,
        seeds = [STAKE_SEED, holder.key().as_ref(), stake_record.nft_mint.as_ref()],
        bump = stake_record.bump,
        constraint = stake_record.holder == holder.key() @ StakingError::Unauthorized,
    )]
    pub stake_record: Account<'info, StakeRecord>,

    #[account(
        mut,
        associated_token::mint = pool_state.yield_mint,
        associated_token::authority = pool_state,
    )]
    pub yield_vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = holder_token_account.mint == pool_state.yield_mint @ StakingError::InvalidMint,
        constraint = holder_token_account.owner == holder.key() @ StakingError::Unauthorized,
    )]
    pub holder_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct UnstakeWithPenalty<'info> {
    #[account(mut)]
    pub holder: Signer<'info>,

    #[account(mut, seeds = [POOL_SEED], bump = pool_state.bump)]
    pub pool_state: Account<'info, PoolState>,

    #[account(
        mut,
        close = holder,
        seeds = [STAKE_SEED, holder.key().as_ref(), stake_record.nft_mint.as_ref()],
        bump = stake_record.bump,
        constraint = stake_record.holder == holder.key() @ StakingError::Unauthorized,
    )]
    pub stake_record: Account<'info, StakeRecord>,

    #[account(constraint = nft_mint.key() == stake_record.nft_mint @ StakingError::InvalidMint)]
    pub nft_mint: Account<'info, Mint>,

    #[account(
        mut,
        associated_token::mint = pool_state.yield_mint,
        associated_token::authority = pool_state,
    )]
    pub yield_vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = holder_token_account.mint == pool_state.yield_mint @ StakingError::InvalidMint,
        constraint = holder_token_account.owner == holder.key() @ StakingError::Unauthorized,
    )]
    pub holder_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        associated_token::mint = nft_mint,
        associated_token::authority = pool_state,
    )]
    pub vault_nft_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = holder_nft_account.mint == nft_mint.key() @ StakingError::InvalidMint,
        constraint = holder_nft_account.owner == holder.key() @ StakingError::Unauthorized,
    )]
    pub holder_nft_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct ForceGovernanceSync<'info> {
    #[account(constraint = governance_authority.key() == pool_state.governance_authority @ StakingError::Unauthorized)]
    pub governance_authority: Signer<'info>,

    #[account(mut, seeds = [POOL_SEED], bump = pool_state.bump)]
    pub pool_state: Account<'info, PoolState>,
}

#[error_code]
pub enum StakingError {
    #[msg("Provided rarity score does not match the on-chain rarity registry")]
    RarityMismatch,
    #[msg("NFT token account must hold exactly one token")]
    InvalidNftAmount,
    #[msg("Caller is not authorized to perform this action")]
    Unauthorized,
    #[msg("Token account mint does not match the expected mint")]
    InvalidMint,
    #[msg("Arithmetic overflow or underflow")]
    MathOverflow,
    #[msg("No yield available to claim")]
    NothingToClaim,
    #[msg("Yield vault balance is insufficient to cover the payout")]
    InsufficientYieldVault,
    #[msg("Governance sync attempted before the minimum interval elapsed")]
    GovernanceSyncTooSoon,
    #[msg("Invalid instruction parameter")]
    InvalidParameter,
}

#[event]
pub struct StakeEvent {
    pub holder: Pubkey,
    pub nft_mint: Pubkey,
    pub rarity_score: u64,
    pub lock_until: i64,
}

#[event]
pub struct ClaimEvent {
    pub holder: Pubkey,
    pub nft_mint: Pubkey,
    pub amount: u64,
}

#[event]
pub struct UnstakeEvent {
    pub holder: Pubkey,
    pub nft_mint: Pubkey,
    pub payout: u64,
    pub penalty: u64,
}

#[event]
pub struct GovernanceSyncEvent {
    pub new_daily_yield_pool: u64,
    pub synced_at: i64,
}

use anchor_lang::prelude::*;
use anchor_lang::solana_program::hash::hashv;
use anchor_lang::system_program::{self, Transfer};

declare_id!("M2MTollRtr111111111111111111111111111111111");

/// Deterministic Multi-Hop Checkpoint & TTL Extension Program for Solana M2M Bots.
/// Enforces per-hop lamport micro-tolls, cryptographic state commitments, and final domain handoff receipts.
#[program]
pub mod m2m_toll_router {
    use super::*;

    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        hop_toll_lamports: u64,
        ttl_extension_lamports: u64,
        base_ttl_secs: i64,
        extension_step_secs: i64,
    ) -> Result<()> {
        require!(hop_toll_lamports > 0 && base_ttl_secs >= 30, RouterError::InvalidConfig);
        let cfg = &mut ctx.accounts.config;
        cfg.operator = ctx.accounts.operator.key();
        cfg.vault = ctx.accounts.vault.key();
        cfg.hop_toll_lamports = hop_toll_lamports;
        cfg.ttl_extension_lamports = ttl_extension_lamports;
        cfg.base_ttl_secs = base_ttl_secs;
        cfg.extension_step_secs = extension_step_secs;
        Ok(())
    }

    pub fn open_route(
        ctx: Context<OpenRoute>,
        route_id: [u8; 32],
        destination_domain_hash: [u8; 32],
        required_hops: u8,
        initial_commitment: [u8; 32],
    ) -> Result<()> {
        require!(
            (2..=8).contains(&required_hops) && destination_domain_hash != [0u8; 32],
            RouterError::InvalidHopCount
        );

        let toll = ctx.accounts.config.hop_toll_lamports;
        collect_lamport_toll(
            ctx.accounts.system_program.to_account_info(),
            ctx.accounts.caller.to_account_info(),
            ctx.accounts.vault.to_account_info(),
            toll,
        )?;

        let now = Clock::get()?.unix_timestamp;
        let expires_at = now
            .checked_add(ctx.accounts.config.base_ttl_secs)
            .ok_or(RouterError::MathOverflow)?;

        let commitment = hashv(&[
            &route_id,
            ctx.accounts.caller.key().as_ref(),
            &destination_domain_hash,
            &initial_commitment,
            &[1u8],
        ])
        .to_bytes();

        let route = &mut ctx.accounts.route_checkpoint;
        route.route_id = route_id;
        route.caller = ctx.accounts.caller.key();
        route.destination_domain_hash = destination_domain_hash;
        route.state_commitment = commitment;
        route.current_hop = 1;
        route.required_hops = required_hops;
        route.expires_at = expires_at;
        route.total_paid_lamports = toll;
        route.completed = false;
        route.bump = ctx.bumps.route_checkpoint;

        emit!(RouteOpenedEvent {
            route_id,
            caller: route.caller,
            destination_domain_hash,
            required_hops,
            expires_at,
            state_commitment: commitment,
            paid_lamports: toll,
        });

        Ok(())
    }

    pub fn advance_hop(
        ctx: Context<MutateRoute>,
        _route_id: [u8; 32],
        state_proof: [u8; 32],
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let route = &mut ctx.accounts.route_checkpoint;

        require!(!route.completed, RouterError::AlreadyCompleted);
        require!(now <= route.expires_at, RouterError::RouteExpired);

        let toll = ctx.accounts.config.hop_toll_lamports;
        collect_lamport_toll(
            ctx.accounts.system_program.to_account_info(),
            ctx.accounts.caller.to_account_info(),
            ctx.accounts.vault.to_account_info(),
            toll,
        )?;

        let next_hop = route
            .current_hop
            .checked_add(1)
            .ok_or(RouterError::MathOverflow)?;

        let next_commitment = hashv(&[
            &route.state_commitment,
            &[next_hop],
            &state_proof,
        ])
        .to_bytes();

        route.current_hop = next_hop;
        route.state_commitment = next_commitment;
        route.total_paid_lamports = route
            .total_paid_lamports
            .checked_add(toll)
            .ok_or(RouterError::MathOverflow)?;

        emit!(HopAdvancedEvent {
            route_id: route.route_id,
            caller: route.caller,
            hop_completed: next_hop,
            required_hops: route.required_hops,
            state_commitment: next_commitment,
            expires_at: route.expires_at,
            paid_lamports: toll,
        });

        if next_hop >= route.required_hops {
            route.completed = true;
            let receipt_digest = hashv(&[
                b"M2M_HANDOFF_V1",
                &route.route_id,
                route.caller.as_ref(),
                &route.destination_domain_hash,
                &next_commitment,
            ])
            .to_bytes();

            emit!(RouteHandoffAuthorizedEvent {
                route_id: route.route_id,
                caller: route.caller,
                destination_domain_hash: route.destination_domain_hash,
                receipt_digest,
                total_paid_lamports: route.total_paid_lamports,
            });
        }

        Ok(())
    }

    pub fn extend_ttl(
        ctx: Context<MutateRoute>,
        _route_id: [u8; 32],
        extension_units: u8,
    ) -> Result<()> {
        require!((1..=10).contains(&extension_units), RouterError::InvalidExtensionUnits);
        let now = Clock::get()?.unix_timestamp;
        let route = &mut ctx.accounts.route_checkpoint;
        require!(!route.completed, RouterError::AlreadyCompleted);

        let fee = ctx
            .accounts
            .config
            .ttl_extension_lamports
            .checked_mul(extension_units as u64)
            .ok_or(RouterError::MathOverflow)?;

        collect_lamport_toll(
            ctx.accounts.system_program.to_account_info(),
            ctx.accounts.caller.to_account_info(),
            ctx.accounts.vault.to_account_info(),
            fee,
        )?;

        let base_ts = if now > route.expires_at { now } else { route.expires_at };
        let added_secs = ctx
            .accounts
            .config
            .extension_step_secs
            .checked_mul(extension_units as i64)
            .ok_or(RouterError::MathOverflow)?;

        route.expires_at = base_ts.checked_add(added_secs).ok_or(RouterError::MathOverflow)?;
        route.total_paid_lamports = route
            .total_paid_lamports
            .checked_add(fee)
            .ok_or(RouterError::MathOverflow)?;

        emit!(RouteTtlExtendedEvent {
            route_id: route.route_id,
            caller: route.caller,
            new_expires_at: route.expires_at,
            paid_lamports: fee,
        });

        Ok(())
    }
}

fn collect_lamport_toll<'info>(
    system_program: AccountInfo<'info>,
    payer: AccountInfo<'info>,
    vault: AccountInfo<'info>,
    lamports: u64,
) -> Result<()> {
    let cpi_ctx = CpiContext::new(
        system_program,
        Transfer {
            from: payer,
            to: vault,
        },
    );
    system_program::transfer(cpi_ctx, lamports)
}

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(
        init,
        payer = operator,
        space = 8 + RouterConfig::SPACE,
        seeds = [b"m2m_config"],
        bump
    )]
    pub config: Account<'info, RouterConfig>,
    /// CHECK: Protocol toll destination vault validated by operator at setup
    #[account(mut)]
    pub vault: UncheckedAccount<'info>,
    #[account(mut)]
    pub operator: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(route_id: [u8; 32])]
pub struct OpenRoute<'info> {
    #[account(seeds = [b"m2m_config"], bump)]
    pub config: Account<'info, RouterConfig>,
    #[account(
        init,
        payer = caller,
        space = 8 + RouteCheckpoint::SPACE,
        seeds = [b"m2m_route", caller.key().as_ref(), &route_id],
        bump
    )]
    pub route_checkpoint: Account<'info, RouteCheckpoint>,
    /// CHECK: Matches configured protocol toll vault
    #[account(mut, address = config.vault)]
    pub vault: UncheckedAccount<'info>,
    #[account(mut)]
    pub caller: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(route_id: [u8; 32])]
pub struct MutateRoute<'info> {
    #[account(seeds = [b"m2m_config"], bump)]
    pub config: Account<'info, RouterConfig>,
    #[account(
        mut,
        seeds = [b"m2m_route", caller.key().as_ref(), &route_id],
        bump = route_checkpoint.bump,
        has_one = caller
    )]
    pub route_checkpoint: Account<'info, RouteCheckpoint>,
    /// CHECK: Matches configured protocol toll vault
    #[account(mut, address = config.vault)]
    pub vault: UncheckedAccount<'info>,
    #[account(mut)]
    pub caller: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[account]
pub struct RouterConfig {
    pub operator: Pubkey,
    pub vault: Pubkey,
    pub hop_toll_lamports: u64,
    pub ttl_extension_lamports: u64,
    pub base_ttl_secs: i64,
    pub extension_step_secs: i64,
}

impl RouterConfig {
    pub const SPACE: usize = 32 + 32 + 8 + 8 + 8 + 8;
}

#[account]
pub struct RouteCheckpoint {
    pub route_id: [u8; 32],
    pub caller: Pubkey,
    pub destination_domain_hash: [u8; 32],
    pub state_commitment: [u8; 32],
    pub current_hop: u8,
    pub required_hops: u8,
    pub expires_at: i64,
    pub total_paid_lamports: u64,
    pub completed: bool,
    pub bump: u8,
}

impl RouteCheckpoint {
    pub const SPACE: usize = 32 + 32 + 32 + 32 + 1 + 1 + 8 + 8 + 1 + 1;
}

#[event]
pub struct RouteOpenedEvent {
    pub route_id: [u8; 32],
    pub caller: Pubkey,
    pub destination_domain_hash: [u8; 32],
    pub required_hops: u8,
    pub expires_at: i64,
    pub state_commitment: [u8; 32],
    pub paid_lamports: u64,
}

#[event]
pub struct HopAdvancedEvent {
    pub route_id: [u8; 32],
    pub caller: Pubkey,
    pub hop_completed: u8,
    pub required_hops: u8,
    pub state_commitment: [u8; 32],
    pub expires_at: i64,
    pub paid_lamports: u64,
}

#[event]
pub struct RouteTtlExtendedEvent {
    pub route_id: [u8; 32],
    pub caller: Pubkey,
    pub new_expires_at: i64,
    pub paid_lamports: u64,
}

#[event]
pub struct RouteHandoffAuthorizedEvent {
    pub route_id: [u8; 32],
    pub caller: Pubkey,
    pub destination_domain_hash: [u8; 32],
    pub receipt_digest: [u8; 32],
    pub total_paid_lamports: u64,
}

#[error_code]
pub enum RouterError {
    #[msg("Invalid router configuration parameters.")]
    InvalidConfig,
    #[msg("Required hops must be between 2 and 8 with a non-zero destination hash.")]
    InvalidHopCount,
    #[msg("Checkpoint TTL has expired; invoke extend_ttl to resume.")]
    RouteExpired,
    #[msg("Route has already completed final handoff.")]
    AlreadyCompleted,
    #[msg("Extension units must be between 1 and 10.")]
    InvalidExtensionUnits,
    #[msg("Arithmetic overflow.")]
    MathOverflow,
}

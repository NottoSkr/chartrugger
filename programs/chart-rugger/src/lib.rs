//! Chart Rugger: one shared table that lives on a MagicBlock Ephemeral Rollup.
//!
//! How a round works:
//! 1. The server locks its secret key by posting only the key's fingerprint.
//! 2. MagicBlock VRF adds randomness nobody controls. Buy-ins open after that.
//! 3. Buy-ins close. How many people are in sets how long rounds tend to last and
//!    how high they can go (see rules.rs).
//! 4. Prices are posted 4 times a second. Players sell or double down straight on the rollup.
//! 5. The server shows its key. This program re-runs the rug check for every
//!    tick, so the round can only end on the tick that was locked in.
//!
//! Chips are practice chips. There is no SOL or token in or out.
use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::anchor::{commit, delegate, ephemeral, vrf, vrf_callback};
use ephemeral_rollups_sdk::cpi::DelegateConfig;
use ephemeral_rollups_sdk::ephem::deprecated::v0::{
    commit_accounts, commit_and_undelegate_accounts,
};
use ephemeral_rollups_sdk::vrf::{
    self,
    consts::program_identity_pubkey,
    instructions::{create_request_randomness_ix_const, RequestRandomnessParams},
    types::SerializableAccountMeta,
};
use solana_sha256_hasher::hashv;

pub mod rules;
use rules::{first_rug, max_ticks, moon_price, round_key};

declare_id!("A4BUV8jPwuzcsUka8AmvbHYky2XfbnMBerXPeDbMrHEG");

const PROGRAM_IDENTITY: Pubkey = program_identity_pubkey(&crate::ID);
pub const TABLE: &[u8] = b"table";
pub const SEATS: usize = 80;
pub const START_CHIPS: u64 = 1000;
pub const MIN_BET: u64 = 10;
/// Buy-ins stay open at least this long, whatever the server does.
pub const MIN_BUY_SECS: i64 = 5;
/// No selling on a price older than this.
pub const STALE_SECS: i64 = 4;
/// An unanswered randomness request can be retried after this long.
pub const VRF_RETRY_SECS: i64 = 8;
/// Holdings are kept in thousandths of a chip so small buys at high prices stay exact.
pub const MILLI: u64 = 1000;

pub const IDLE: u8 = 0;
pub const DRAWING: u8 = 1;
pub const BUYING: u8 = 2;
pub const LIVE: u8 = 3;
pub const RUGGED: u8 = 4;
pub const MOONED: u8 = 5;

#[ephemeral]
#[program]
pub mod chart_rugger {
    use super::*;

    /// Creates the table. Only the wallet that deployed the program can.
    pub fn initialize(ctx: Context<Initialize>, operator: Pubkey) -> Result<()> {
        ctx.accounts.table.load_init()?.operator = operator;
        Ok(())
    }

    /// Moves the table onto a MagicBlock rollup.
    pub fn delegate_table(ctx: Context<DelegateTable>) -> Result<()> {
        ctx.accounts.delegate_table(
            &ctx.accounts.payer,
            &[TABLE],
            DelegateConfig {
                validator: ctx.remaining_accounts.first().map(|a| a.key()),
                ..Default::default()
            },
        )?;
        Ok(())
    }

    /// Locks the server's key for the next round and asks MagicBlock for randomness.
    pub fn open(ctx: Context<Open>, round: u64, fingerprint: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let table_key = ctx.accounts.table.key();
        {
            let t = &mut ctx.accounts.table.load_mut()?;
            let retry = t.status == DRAWING && round == t.round && now - t.opened_at >= VRF_RETRY_SECS;
            if retry {
                // Same lock, just ask again. The server can't swap its key here.
                require!(fingerprint == t.fingerprint, Oops::WrongKey);
            } else {
                require!(matches!(t.status, IDLE | RUGGED | MOONED), Oops::NotNow);
                require!(round == t.round + 1, Oops::NotNow);
                t.round = round;
                t.fingerprint = fingerprint;
                t.status = DRAWING;
                t.tick = 0;
                t.price = 100;
                t.peak = 100;
                t.buys = 0;
            }
            t.opened_at = now;
        }
        let params = RequestRandomnessParams {
            payer: ctx.accounts.operator.key(),
            oracle_queue: ctx.accounts.oracle_queue.key(),
            callback_program_id: ID,
            callback_discriminator: instruction::CallbackDraw::DISCRIMINATOR.to_vec(),
            caller_seed: hashv(&[&fingerprint, &now.to_le_bytes()]).to_bytes(),
            accounts_metas: Some(vec![SerializableAccountMeta {
                pubkey: table_key,
                is_signer: false,
                is_writable: true,
            }]),
            callback_args: None,
            ..Default::default()
        };
        let ix = create_request_randomness_ix_const(params, PROGRAM_IDENTITY);
        ctx.accounts
            .invoke_signed_vrf(&ctx.accounts.operator.to_account_info(), &ix)?;
        Ok(())
    }

    /// MagicBlock delivers the randomness. Buy-ins open.
    pub fn callback_draw(ctx: Context<CallbackDraw>, randomness: [u8; 32]) -> Result<()> {
        let t = &mut ctx.accounts.table.load_mut()?;
        require!(t.status == DRAWING, Oops::NotNow);
        t.vrf = randomness;
        t.status = BUYING;
        t.opened_at = Clock::get()?.unix_timestamp;
        Ok(())
    }

    /// Take a seat with 1,000 chips, or get new chips if you're out.
    pub fn sit(ctx: Context<Play>) -> Result<()> {
        let me = ctx.accounts.player.key();
        let t = &mut ctx.accounts.table.load_mut()?;
        let round = t.round;
        if let Some(s) = t.seats.iter_mut().find(|s| s.player == me) {
            require!(s.bet == 0 && s.chips < MIN_BET, Oops::StillHasChips);
            s.chips = START_CHIPS;
            s.seen = round as u32;
            return Ok(());
        }
        // Empty seat first, otherwise whoever has been gone the longest.
        let s = t
            .seats
            .iter_mut()
            .filter(|s| s.player == Pubkey::default() || (s.bet == 0 && (s.seen as u64) + 5 < round))
            .min_by_key(|s| if s.player == Pubkey::default() { 0 } else { s.seen + 1 })
            .ok_or(Oops::TableFull)?;
        *s = Seat { player: me, chips: START_CHIPS, seen: round as u32, ..bytemuck::Zeroable::zeroed() };
        Ok(())
    }

    /// Buy in at 1.00x.
    pub fn buy(ctx: Context<Play>, round: u64, chips: u64) -> Result<()> {
        let me = ctx.accounts.player.key();
        let t = &mut ctx.accounts.table.load_mut()?;
        require!(t.status == BUYING && t.round == round, Oops::NotNow);
        let s = t.seats.iter_mut().find(|s| s.player == me).ok_or(Oops::NoSeat)?;
        require!(s.bet == 0 && s.sold_round as u64 != round, Oops::AlreadyIn);
        require!(chips >= MIN_BET && chips <= s.chips, Oops::BadAmount);
        s.chips -= chips;
        s.bet = chips.checked_mul(MILLI).ok_or(Oops::BadAmount)?;
        s.cost = u32::try_from(chips).map_err(|_| Oops::BadAmount)?;
        s.seen = round as u32;
        t.buys += 1;
        Ok(())
    }

    /// Double down: put in as many chips again, at the price on the table right now.
    /// `cost` is what the player thinks they have in, so a repeated tap can't double twice.
    pub fn double(ctx: Context<Play>, round: u64, cost: u32) -> Result<()> {
        let me = ctx.accounts.player.key();
        let now = Clock::get()?.unix_timestamp;
        let t = &mut ctx.accounts.table.load_mut()?;
        require!(t.status == LIVE && t.round == round && t.tick > 0, Oops::NotNow);
        require!(now - t.tick_at <= STALE_SECS, Oops::StalePrice);
        let price = t.price as u64;
        let s = t.seats.iter_mut().find(|s| s.player == me).ok_or(Oops::NoSeat)?;
        require!(s.bet > 0, Oops::NotIn);
        require!(s.cost == cost, Oops::NotNow);
        let chips = cost as u64;
        require!(chips <= s.chips, Oops::BadAmount);
        s.chips -= chips;
        s.bet = s.bet.checked_add(chips * MILLI * 100 / price).ok_or(Oops::BadAmount)?;
        s.cost = cost.checked_mul(2).ok_or(Oops::BadAmount)?;
        Ok(())
    }

    /// Sell at the price on the table right now.
    pub fn sell(ctx: Context<Play>, round: u64) -> Result<()> {
        let me = ctx.accounts.player.key();
        let now = Clock::get()?.unix_timestamp;
        let t = &mut ctx.accounts.table.load_mut()?;
        require!(t.status == LIVE && t.round == round && t.tick > 0, Oops::NotNow);
        require!(now - t.tick_at <= STALE_SECS, Oops::StalePrice);
        let (price, tick) = (t.price, t.tick);
        let s = t.seats.iter_mut().find(|s| s.player == me).ok_or(Oops::NoSeat)?;
        require!(s.bet > 0, Oops::NotIn);
        s.cash_out(price, tick, round)
    }

    /// Closes buy-ins and opens the chart. The crowd is final from here.
    pub fn start(ctx: Context<Operate>, round: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let t = &mut ctx.accounts.table.load_mut()?;
        require!(t.round == round && t.status == BUYING, Oops::NotNow);
        require!(now - t.opened_at >= MIN_BUY_SECS, Oops::NotNow);
        t.status = LIVE;
        t.tick_at = now;
        Ok(())
    }

    /// The server posts the next price.
    pub fn tick(ctx: Context<Operate>, round: u64, tick: u32, price: u32) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let t = &mut ctx.accounts.table.load_mut()?;
        require!(t.round == round && t.status == LIVE, Oops::NotNow);
        require!(tick > t.tick && tick < max_ticks(t.buys) && price > 0, Oops::NotNow);
        t.tick = tick;
        t.price = price;
        t.peak = t.peak.max(price);
        t.tick_at = now;
        Ok(())
    }

    /// Ends the round. The key must match the fingerprint, and the rug has to
    /// land on exactly this tick, or the whole thing is rejected.
    pub fn finish(ctx: Context<Operate>, round: u64, end: u32, price: u32, server_key: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let t = &mut ctx.accounts.table.load_mut()?;
        require!(t.round == round && t.status == LIVE, Oops::NotNow);
        require!(end > t.tick && end <= max_ticks(t.buys), Oops::WrongEnd);
        require!(hashv(&[&server_key]).to_bytes() == t.fingerprint, Oops::WrongKey);
        match first_rug(&round_key(&server_key, &t.vrf), end, t.buys) {
            Some(i) => {
                require!(i == end, Oops::WrongEnd);
                t.status = RUGGED;
                t.price = 0;
                for s in t.seats.iter_mut() {
                    s.bet = 0;
                    s.cost = 0;
                }
            }
            None => {
                // No rug yet: only a moon can end it, and everyone still in gets paid.
                require!(price >= moon_price(t.buys) || end == max_ticks(t.buys), Oops::WrongEnd);
                t.status = MOONED;
                t.price = price;
                t.peak = t.peak.max(price);
                for s in t.seats.iter_mut().filter(|s| s.bet > 0) {
                    s.cash_out(price, end, round)?;
                }
            }
        }
        t.server_key = server_key;
        t.tick = end;
        t.tick_at = now;
        Ok(())
    }

    /// Writes the table's current state back to Solana.
    pub fn save(ctx: Context<Save>) -> Result<()> {
        commit_accounts(
            &ctx.accounts.operator.to_account_info(),
            vec![&ctx.accounts.table.to_account_info()],
            &ctx.accounts.magic_context.to_account_info(),
            &ctx.accounts.magic_program.to_account_info(),
            None,
        )?;
        Ok(())
    }

    /// Writes the state back and takes the table off the rollup.
    pub fn undelegate(ctx: Context<Save>) -> Result<()> {
        commit_and_undelegate_accounts(
            &ctx.accounts.operator.to_account_info(),
            vec![&ctx.accounts.table.to_account_info()],
            &ctx.accounts.magic_context.to_account_info(),
            &ctx.accounts.magic_program.to_account_info(),
            None,
        )?;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(init, payer = authority, space = 8 + core::mem::size_of::<Table>(), seeds = [TABLE], bump)]
    pub table: AccountLoader<'info, Table>,
    #[account(constraint = program.programdata_address()? == Some(program_data.key()))]
    pub program: Program<'info, crate::program::ChartRugger>,
    #[account(constraint = program_data.upgrade_authority_address == Some(authority.key()))]
    pub program_data: Account<'info, ProgramData>,
    pub system_program: Program<'info, System>,
}

#[delegate]
#[derive(Accounts)]
pub struct DelegateTable<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: the table, checked by its seeds
    #[account(mut, del, seeds = [TABLE], bump)]
    pub table: UncheckedAccount<'info>,
    #[account(constraint = program.programdata_address()? == Some(program_data.key()))]
    pub program: Program<'info, crate::program::ChartRugger>,
    #[account(constraint = program_data.upgrade_authority_address == Some(payer.key()))]
    pub program_data: Account<'info, ProgramData>,
}

#[vrf]
#[derive(Accounts)]
pub struct Open<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,
    #[account(mut, seeds = [TABLE], bump, has_one = operator)]
    pub table: AccountLoader<'info, Table>,
    /// CHECK: MagicBlock's randomness queue
    #[account(mut, address = vrf::consts::DEFAULT_EPHEMERAL_QUEUE)]
    pub oracle_queue: UncheckedAccount<'info>,
}

#[vrf_callback]
#[derive(Accounts)]
pub struct CallbackDraw<'info> {
    #[account(mut, seeds = [TABLE], bump)]
    pub table: AccountLoader<'info, Table>,
}

#[derive(Accounts)]
pub struct Play<'info> {
    pub player: Signer<'info>,
    #[account(mut, seeds = [TABLE], bump)]
    pub table: AccountLoader<'info, Table>,
}

#[derive(Accounts)]
pub struct Operate<'info> {
    pub operator: Signer<'info>,
    #[account(mut, seeds = [TABLE], bump, has_one = operator)]
    pub table: AccountLoader<'info, Table>,
}

#[commit]
#[derive(Accounts)]
pub struct Save<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,
    #[account(mut, seeds = [TABLE], bump, has_one = operator)]
    pub table: AccountLoader<'info, Table>,
}

#[account(zero_copy)]
#[repr(C)]
pub struct Table {
    pub operator: Pubkey,        // 8
    pub fingerprint: [u8; 32],   // 40  sha256 of the server key, posted first
    pub vrf: [u8; 32],           // 72  MagicBlock randomness
    pub server_key: [u8; 32],    // 104 shown when the last round ended
    pub round: u64,              // 136
    pub opened_at: i64,          // 144
    pub tick_at: i64,            // 152
    pub tick: u32,               // 160
    pub price: u32,              // 164 100 = 1.00x
    pub peak: u32,               // 168
    pub buys: u32,               // 172
    pub status: u8,              // 176
    pub _pad: [u8; 7],
    pub seats: [Seat; SEATS],    // 184
}

#[zero_copy]
#[repr(C)]
pub struct Seat {
    pub player: Pubkey,
    pub chips: u64,       // 32
    pub bet: u64,         // 40 what they hold, in thousandths of a chip at 1.00x
    pub seen: u32,        // 48 last round they played
    pub cost: u32,        // 52 chips they've put in this round
    pub sold_round: u32,  // 56
    pub sold_cost: u32,   // 60 chips they had put in when they sold
    pub sold_pay: u64,    // 64 chips they got back
    pub sold_price: u32,  // 72
    pub sold_tick: u32,   // 76
}

impl Seat {
    fn cash_out(&mut self, price: u32, tick: u32, round: u64) -> Result<()> {
        let pay = (self.bet as u128 * price as u128 / (MILLI * 100) as u128) as u64;
        self.chips = self.chips.checked_add(pay).ok_or(Oops::BadAmount)?;
        self.sold_cost = self.cost;
        self.sold_pay = pay;
        self.bet = 0;
        self.cost = 0;
        self.sold_round = round as u32;
        self.sold_price = price;
        self.sold_tick = tick;
        Ok(())
    }
}

#[error_code]
pub enum Oops {
    #[msg("Not right now")]
    NotNow,
    #[msg("The key doesn't match the fingerprint")]
    WrongKey,
    #[msg("The round can't end on this tick")]
    WrongEnd,
    #[msg("You still have chips")]
    StillHasChips,
    #[msg("The table is full")]
    TableFull,
    #[msg("Take a seat first")]
    NoSeat,
    #[msg("You're already in this round")]
    AlreadyIn,
    #[msg("You're not in this round")]
    NotIn,
    #[msg("Bad amount")]
    BadAmount,
    #[msg("The price is stale")]
    StalePrice,
}

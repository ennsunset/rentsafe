use anchor_lang::prelude::*;
use anchor_lang::system_program;

// Solana Playground replaces this with your real Program ID when you build.
declare_id!("GgzfJR4UQt42gfJYaDUEBUaJvEp2LyMW26ia6XLoRj6K");

#[program]
pub mod rentsafe {
    use super::*;

    /// Student locks rent for a hostel listing until they move in.
    /// amount is in lamports (1 SOL = 1_000_000_000 lamports).
    /// move_in_deadline is a Unix timestamp in seconds.
    pub fn deposit(
        ctx: Context<Deposit>,
        listing_id: u64,
        amount: u64,
        move_in_deadline: i64,
    ) -> Result<()> {
        require!(amount > 0, RentSafeError::InvalidAmount);
        let now = Clock::get()?.unix_timestamp;
        require!(move_in_deadline > now, RentSafeError::DeadlineInPast);

        // Move the rent from the student's wallet into the escrow account.
        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.student.to_account_info(),
                    to: ctx.accounts.escrow.to_account_info(),
                },
            ),
            amount,
        )?;

        let escrow = &mut ctx.accounts.escrow;
        escrow.student = ctx.accounts.student.key();
        escrow.landlord = ctx.accounts.landlord.key();
        escrow.listing_id = listing_id;
        escrow.amount = amount;
        escrow.move_in_deadline = move_in_deadline;
        escrow.bump = ctx.bumps.escrow;
        Ok(())
    }

    /// Student confirms move-in: rent goes to the landlord,
    /// and the account's rent deposit goes back to the student.
    pub fn confirm_move_in(ctx: Context<Settle>) -> Result<()> {
        let amount = ctx.accounts.escrow.amount;
        let escrow_info = ctx.accounts.escrow.to_account_info();
        let landlord_info = ctx.accounts.landlord.to_account_info();

        **escrow_info.try_borrow_mut_lamports()? -= amount;
        **landlord_info.try_borrow_mut_lamports()? += amount;
        Ok(())
    }

    /// After the move-in deadline passes without confirmation,
    /// the student takes everything back.
    pub fn refund(ctx: Context<Refund>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(
            now >= ctx.accounts.escrow.move_in_deadline,
            RentSafeError::DeadlineNotReached
        );
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(listing_id: u64)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub student: Signer<'info>,

    pub landlord: SystemAccount<'info>,

    #[account(
        init,
        payer = student,
        space = 8 + Escrow::INIT_SPACE,
        seeds = [b"escrow", student.key().as_ref(), &listing_id.to_le_bytes()],
        bump
    )]
    pub escrow: Account<'info, Escrow>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(mut)]
    pub student: Signer<'info>,

    #[account(mut)]
    pub landlord: SystemAccount<'info>,

    #[account(
        mut,
        has_one = student,
        has_one = landlord,
        close = student
    )]
    pub escrow: Account<'info, Escrow>,
}

#[derive(Accounts)]
pub struct Refund<'info> {
    #[account(mut)]
    pub student: Signer<'info>,

    #[account(mut, has_one = student, close = student)]
    pub escrow: Account<'info, Escrow>,
}

#[account]
#[derive(InitSpace)]
pub struct Escrow {
    pub student: Pubkey,
    pub landlord: Pubkey,
    pub listing_id: u64,
    pub amount: u64,
    pub move_in_deadline: i64,
    pub bump: u8,
}

#[error_code]
pub enum RentSafeError {
    #[msg("Amount must be greater than zero")]
    InvalidAmount,
    #[msg("Move-in deadline must be in the future")]
    DeadlineInPast,
    #[msg("Refund is only available after the move-in deadline")]
    DeadlineNotReached,
}

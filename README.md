# RentSafe

Hostel rent escrow for students on Solana.

Students in Ghana often pay hostel rent upfront to agents or landlords they have never met, then arrive to find the room is not as advertised or does not exist. RentSafe locks the rent in a Solana program until the student moves in.

## How it works

1. **Deposit:** the student pays rent into an escrow account (a PDA) tied to their wallet, a booking ID and a move-in deadline.
2. **Confirm move-in:** once the student moves in and confirms, the rent is released to the landlord.
3. **Refund:** if the deadline passes without confirmation, the student takes the full amount back.

Neither side has to trust the other. The landlord can see the rent is locked before handing over keys, and the student never pays for a room that does not exist.

## Live demo

https://rentsafe-rosy.vercel.app

## Program

- Network: Solana devnet
- Program ID: `GgzfJR4UQt42gfJYaDUEBUaJvEp2LyMW26ia6XLoRj6K`
- Source: `program/lib.rs` (Anchor)

## Tech stack

- Anchor (Rust) smart contract
- Next.js frontend with Solana Wallet Adapter (Phantom)
- Deployed on Vercel

## Run locally

```bash
npm install
npm run dev
```

Set your wallet to Devnet and open http://localhost:3000.

## Next steps

- USDC (SPL token) payments instead of SOL
- Landlord dashboard and verified listings
- Dispute resolution with a neutral arbiter

import { Buffer } from "buffer";
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
} from "@solana/web3.js";

// Paste the Program ID from Solana Playground here.
export const PROGRAM_ID = new PublicKey("GgzfJR4UQt42gfJYaDUEBUaJvEp2LyMW26ia6XLoRj6K");

// Anchor instruction discriminators: first 8 bytes of sha256("global:<name>")
const DISC = {
  deposit: Buffer.from([242, 35, 198, 137, 82, 225, 242, 182]),
  confirmMoveIn: Buffer.from([64, 41, 240, 161, 14, 179, 229, 232]),
  refund: Buffer.from([2, 96, 183, 251, 63, 208, 46, 46]),
};

function u64(n: bigint): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n);
  return b;
}

function i64(n: bigint): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigInt64LE(n);
  return b;
}

export function findEscrow(student: PublicKey, listingId: bigint): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("escrow"), student.toBuffer(), u64(listingId)],
    PROGRAM_ID
  );
  return pda;
}

export function depositIx(
  student: PublicKey,
  landlord: PublicKey,
  listingId: bigint,
  lamports: bigint,
  moveInDeadline: bigint
): TransactionInstruction {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: student, isSigner: true, isWritable: true },
      { pubkey: landlord, isSigner: false, isWritable: false },
      { pubkey: findEscrow(student, listingId), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([DISC.deposit, u64(listingId), u64(lamports), i64(moveInDeadline)]),
  });
}

export function confirmMoveInIx(
  student: PublicKey,
  landlord: PublicKey,
  listingId: bigint
): TransactionInstruction {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: student, isSigner: true, isWritable: true },
      { pubkey: landlord, isSigner: false, isWritable: true },
      { pubkey: findEscrow(student, listingId), isSigner: false, isWritable: true },
    ],
    data: DISC.confirmMoveIn,
  });
}

export function refundIx(student: PublicKey, listingId: bigint): TransactionInstruction {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: student, isSigner: true, isWritable: true },
      { pubkey: findEscrow(student, listingId), isSigner: false, isWritable: true },
    ],
    data: DISC.refund,
  });
}

export type EscrowState = {
  student: PublicKey;
  landlord: PublicKey;
  listingId: bigint;
  amount: bigint;
  moveInDeadline: bigint;
};

// Layout: 8 discriminator | 32 student | 32 landlord | 8 listing_id | 8 amount | 8 deadline | 1 bump
export function decodeEscrow(data: Buffer): EscrowState {
  const b = Buffer.from(data);
  return {
    student: new PublicKey(b.subarray(8, 40)),
    landlord: new PublicKey(b.subarray(40, 72)),
    listingId: b.readBigUInt64LE(72),
    amount: b.readBigUInt64LE(80),
    moveInDeadline: b.readBigInt64LE(88),
  };
}

export const ESCROW_SIZE = 97;

export type EscrowEntry = { pubkey: PublicKey; state: EscrowState };

// Fetch all escrows where the given wallet is the student (offset 8) or landlord (offset 40)
export async function fetchEscrows(
  connection: import("@solana/web3.js").Connection,
  role: "student" | "landlord",
  wallet: PublicKey
): Promise<EscrowEntry[]> {
  const accounts = await connection.getProgramAccounts(PROGRAM_ID, {
    filters: [
      { dataSize: ESCROW_SIZE },
      { memcmp: { offset: role === "student" ? 8 : 40, bytes: wallet.toBase58() } },
    ],
  });
  return accounts
    .map((a) => ({ pubkey: a.pubkey, state: decodeEscrow(a.account.data as Buffer) }))
    .sort((a, b) => Number(a.state.listingId - b.state.listingId));
}

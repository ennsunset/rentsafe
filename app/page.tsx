"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  confirmMoveInIx,
  decodeEscrow,
  depositIx,
  EscrowState,
  findEscrow,
  refundIx,
} from "@/lib/rentsafe";

const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false }
);

// Demo listing. In a full version this comes from a listings database.
const HOSTEL = {
  name: "Unity Hall Annex, Room B12",
  location: "Tesano, near GCTU, Accra",
  priceSol: 0.1,
};

const card: React.CSSProperties = {
  background: "#16161f",
  border: "1px solid #2a2a3a",
  borderRadius: 16,
  padding: 20,
  marginBottom: 16,
};
const input: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  background: "#0b0b12",
  color: "#f2f2f7",
  border: "1px solid #2a2a3a",
  borderRadius: 10,
  padding: "10px 12px",
  fontSize: 14,
  marginTop: 6,
};
const btn = (bg: string): React.CSSProperties => ({
  background: bg,
  color: "white",
  border: "none",
  borderRadius: 10,
  padding: "12px 16px",
  fontSize: 15,
  fontWeight: 600,
  cursor: "pointer",
  flex: 1,
});

export default function Home() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [landlord, setLandlord] = useState("");
  const [listingId, setListingId] = useState("1");
  const [deadlineMinutes, setDeadlineMinutes] = useState("2");
  const [escrow, setEscrow] = useState<EscrowState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [lastSig, setLastSig] = useState("");
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));

  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);

  const refresh = useCallback(async () => {
    if (!publicKey) return setEscrow(null);
    try {
      const pda = findEscrow(publicKey, BigInt(listingId || "0"));
      const info = await connection.getAccountInfo(pda);
      setEscrow(info ? decodeEscrow(info.data) : null);
    } catch {
      setEscrow(null);
    }
  }, [connection, publicKey, listingId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function send(ix: TransactionInstruction, label: string) {
    if (!publicKey) return;
    setBusy(true);
    setMessage(`${label}: waiting for wallet approval...`);
    try {
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
      const tx = new Transaction({ feePayer: publicKey, blockhash, lastValidBlockHeight }).add(ix);
      const sig = await sendTransaction(tx, connection);
      setMessage(`${label}: confirming on Solana...`);
      await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      setLastSig(sig);
      setMessage(`${label}: done`);
      await refresh();
    } catch (e: any) {
      setMessage(`${label} failed: ${e?.message ?? String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  function pay() {
    if (!publicKey) return;
    let landlordKey: PublicKey;
    try {
      landlordKey = new PublicKey(landlord.trim());
    } catch {
      return setMessage("Enter a valid landlord wallet address");
    }
    const lamports = BigInt(Math.round(HOSTEL.priceSol * LAMPORTS_PER_SOL));
    const deadline = BigInt(Math.floor(Date.now() / 1000) + Number(deadlineMinutes || "2") * 60);
    send(depositIx(publicKey, landlordKey, BigInt(listingId), lamports, deadline), "Pay into escrow");
  }

  function confirm() {
    if (!publicKey || !escrow) return;
    send(confirmMoveInIx(publicKey, escrow.landlord, BigInt(listingId)), "Confirm move-in");
  }

  function refund() {
    if (!publicKey) return;
    send(refundIx(publicKey, BigInt(listingId)), "Refund");
  }

  const secondsLeft = escrow ? Number(escrow.moveInDeadline) - now : 0;
  const short = (k: PublicKey) => k.toBase58().slice(0, 4) + "..." + k.toBase58().slice(-4);

  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "32px 20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 28 }}>RentSafe</h1>
          <p style={{ margin: "4px 0 0", color: "#9a9ab0", fontSize: 14 }}>
            Your hostel rent stays locked until you move in.
          </p>
        </div>
        <WalletMultiButton />
      </div>

      <div style={card}>
        <div style={{ fontSize: 12, color: "#9a9ab0", textTransform: "uppercase", letterSpacing: 1 }}>Listing</div>
        <h2 style={{ margin: "6px 0 2px", fontSize: 20 }}>{HOSTEL.name}</h2>
        <div style={{ color: "#9a9ab0", fontSize: 14 }}>{HOSTEL.location}</div>
        <div style={{ marginTop: 12, fontSize: 22, fontWeight: 700 }}>{HOSTEL.priceSol} SOL</div>
      </div>

      {!publicKey ? (
        <div style={card}>Connect your wallet (set to Devnet) to continue.</div>
      ) : escrow ? (
        <div style={card}>
          <div style={{ fontSize: 12, color: "#9a9ab0", textTransform: "uppercase", letterSpacing: 1 }}>Escrow status</div>
          <p style={{ fontSize: 18, fontWeight: 600, margin: "8px 0" }}>
            {Number(escrow.amount) / LAMPORTS_PER_SOL} SOL locked
          </p>
          <p style={{ color: "#9a9ab0", fontSize: 14, margin: "4px 0" }}>Landlord: {short(escrow.landlord)}</p>
          <p style={{ color: "#9a9ab0", fontSize: 14, margin: "4px 0 16px" }}>
            {secondsLeft > 0
              ? `Move-in deadline in ${Math.floor(secondsLeft / 60)}m ${secondsLeft % 60}s`
              : "Deadline passed: you can take a refund"}
          </p>
          <div style={{ display: "flex", gap: 10 }}>
            <button style={btn("#16a34a")} disabled={busy} onClick={confirm}>
              I moved in: release rent
            </button>
            <button
              style={{ ...btn("#dc2626"), opacity: secondsLeft > 0 ? 0.5 : 1 }}
              disabled={busy || secondsLeft > 0}
              onClick={refund}
            >
              Refund
            </button>
          </div>
        </div>
      ) : (
        <div style={card}>
          <label style={{ fontSize: 14 }}>
            Landlord wallet address
            <input style={input} value={landlord} onChange={(e) => setLandlord(e.target.value)} placeholder="Landlord's Solana address" />
          </label>
          <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
            <label style={{ fontSize: 14, flex: 1 }}>
              Booking ID
              <input style={input} value={listingId} onChange={(e) => setListingId(e.target.value.replace(/\D/g, ""))} />
            </label>
            <label style={{ fontSize: 14, flex: 1 }}>
              Move-in window (minutes)
              <input style={input} value={deadlineMinutes} onChange={(e) => setDeadlineMinutes(e.target.value.replace(/\D/g, ""))} />
            </label>
          </div>
          <button style={{ ...btn("#7c3aed"), width: "100%", marginTop: 16 }} disabled={busy} onClick={pay}>
            Pay {HOSTEL.priceSol} SOL into escrow
          </button>
        </div>
      )}

      {message && <div style={{ ...card, fontSize: 14 }}>{message}</div>}
      {lastSig && (
        <a
          href={`https://explorer.solana.com/tx/${lastSig}?cluster=devnet`}
          target="_blank"
          rel="noreferrer"
          style={{ color: "#a78bfa", fontSize: 14 }}
        >
          View last transaction on Solana Explorer
        </a>
      )}
    </main>
  );
}

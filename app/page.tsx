"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  confirmMoveInIx,
  depositIx,
  EscrowEntry,
  fetchEscrows,
  PROGRAM_ID,
  refundIx,
} from "@/lib/rentsafe";

const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false }
);

// Demo landlord wallet (devnet). In production each listing stores its verified landlord.
const DEMO_LANDLORD = "3db77DEcPtKnnjkqGwFC3U1pABtT8EDpYHH1Wci3GLcJ";

const LISTINGS = [
  {
    id: 11,
    name: "Unity Hall Annex, Room B12",
    location: "Tesano, near GCTU, Accra",
    beds: "2 in a room · Wi-Fi · Water included",
    priceSol: 0.1,
    image: "/hostels/unity.jpg",
    gradient: "linear-gradient(135deg, #3d5afe, #7c8cff)",
  },
  {
    id: 12,
    name: "Bethel Court Hostel",
    location: "Abelemkpe, Accra",
    beds: "4 in a room · Study area · Security",
    priceSol: 0.15,
    image: "/hostels/bethel.jpg",
    gradient: "linear-gradient(135deg, #0ea5e9, #6ee7f9)",
  },
  {
    id: 13,
    name: "Royal Gate Residence",
    location: "Dzorwulu, Accra",
    beds: "1 in a room · AC · Kitchen",
    priceSol: 0.2,
    image: "/hostels/royal.jpg",
    gradient: "linear-gradient(135deg, #8b5cf6, #f0abfc)",
  },
];

const short = (k: PublicKey | string) => {
  const s = typeof k === "string" ? k : k.toBase58();
  return s.slice(0, 4) + "..." + s.slice(-4);
};
const listingName = (id: bigint) =>
  LISTINGS.find((l) => BigInt(l.id) === id)?.name ?? `Booking #${id.toString()}`;

export default function Home() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [windowMinutes, setWindowMinutes] = useState("2");
  const [tab, setTab] = useState<"student" | "landlord">("student");
  const [studentEscrows, setStudentEscrows] = useState<EscrowEntry[]>([]);
  const [landlordEscrows, setLandlordEscrows] = useState<EscrowEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; sig?: string } | null>(null);
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));

  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);

  const refresh = useCallback(async () => {
    if (!publicKey) {
      setStudentEscrows([]);
      setLandlordEscrows([]);
      return;
    }
    try {
      const [s, l] = await Promise.all([
        fetchEscrows(connection, "student", publicKey),
        fetchEscrows(connection, "landlord", publicKey),
      ]);
      setStudentEscrows(s);
      setLandlordEscrows(l);
    } catch (e) {
      console.error(e);
    }
  }, [connection, publicKey]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function send(ix: TransactionInstruction, label: string) {
    if (!publicKey) return;
    setBusy(true);
    setToast({ text: `${label}: approve in your wallet...` });
    try {
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
      const tx = new Transaction({ feePayer: publicKey, blockhash, lastValidBlockHeight }).add(ix);
      const sig = await sendTransaction(tx, connection);
      setToast({ text: `${label}: confirming on Solana...` });
      await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      setToast({ text: `${label}: done`, sig });
      await refresh();
    } catch (e: any) {
      setToast({ text: `${label} failed: ${e?.message ?? String(e)}` });
    } finally {
      setBusy(false);
    }
  }

  function book(listing: (typeof LISTINGS)[number]) {
    if (!publicKey) return;
    const lamports = BigInt(Math.round(listing.priceSol * LAMPORTS_PER_SOL));
    const deadline = BigInt(Math.floor(Date.now() / 1000) + Number(windowMinutes || "2") * 60);
    send(
      depositIx(publicKey, new PublicKey(DEMO_LANDLORD), BigInt(listing.id), lamports, deadline),
      `Lock rent for ${listing.name}`
    );
  }

  const hasBooking = (id: number) => studentEscrows.some((e) => e.state.listingId === BigInt(id));
  const totalLocked = studentEscrows.reduce((sum, e) => sum + Number(e.state.amount), 0) / LAMPORTS_PER_SOL;

  function timeLeft(deadline: bigint) {
    const s = Number(deadline) - now;
    if (s <= 0) return null;
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m ${sec}s`;
  }

  const rows = tab === "student" ? studentEscrows : landlordEscrows;

  return (
    <>
      <div className="topbar">
        <div className="wrap">
          <span>Running on Solana devnet</span>
          <a href={`https://explorer.solana.com/address/${PROGRAM_ID.toBase58()}?cluster=devnet`} target="_blank" rel="noreferrer">
            Program {short(PROGRAM_ID)} ↗
          </a>
        </div>
      </div>

      <nav className="nav">
        <div className="wrap">
          <a href="#" className="logo">
            <span className="logo-mark">RS</span>
            <span>
              RentSafe
              <small>Hostel escrow</small>
            </span>
          </a>
          <div className="nav-links">
            <a href="#how">How it works</a>
            <a href="#listings">Hostels</a>
            <a href="#bookings">My bookings</a>
          </div>
          <WalletMultiButton />
        </div>
      </nav>

      <header className="hero">
        <div className="wrap">
          <div>
            <span className="eyebrow">For students in Ghana</span>
            <h1>Pay hostel rent only when the room is real.</h1>
            <p>
              RentSafe locks your rent in a Solana smart contract. The landlord gets paid the moment you move in,
              and if they don&apos;t deliver by the deadline, you take your money back. No agent can run off with it.
            </p>
            <div className="hero-actions">
              <a className="btn btn-primary" href="#listings">Find a hostel</a>
              <a className="btn btn-ghost" href="#how">How it works</a>
            </div>
          </div>
          <div className="mock">
            <div className="mock-card">
              <span className="pill pill-lock">● Rent locked in escrow</span>
              <div className="mock-amount">0.1 SOL</div>
              <div className="muted">Unity Hall Annex, Room B12</div>
              <div className="mock-row"><span>Landlord</span><b style={{ color: "#1f2430" }}>{short(DEMO_LANDLORD)}</b></div>
              <div className="mock-row"><span>Move-in deadline</span><b style={{ color: "#1f2430" }}>15 Jan</b></div>
            </div>
            <div className="steps-mini">
              <div className="step-mini"><span className="step-dot">1</span>Student locks rent on-chain</div>
              <div className="step-mini"><span className="step-dot" style={{ background: "#16a34a" }}>2</span>Moves in, confirms, landlord is paid</div>
              <div className="step-mini"><span className="step-dot" style={{ background: "#e5484d" }}>3</span>No room by deadline? Full refund</div>
            </div>
          </div>
        </div>
      </header>

      <section className="section section-alt" id="how">
        <div className="wrap">
          <div className="section-head">
            <h2>How RentSafe works</h2>
            <p>Neither side has to trust the other. The rules live in a program on Solana that nobody can change or bypass.</p>
          </div>
          <div className="grid-3">
            <div className="card">
              <div className="icon-box" style={{ background: "#eef1ff", color: "#3d5afe" }}>1</div>
              <h3>Lock your rent</h3>
              <p>Pick a hostel and pay into an escrow account tied to your wallet and booking. The landlord can see it&apos;s locked, but can&apos;t touch it yet.</p>
            </div>
            <div className="card">
              <div className="icon-box" style={{ background: "#e7f8ee", color: "#16a34a" }}>2</div>
              <h3>Move in and confirm</h3>
              <p>When you arrive and the room matches the listing, tap confirm. The rent is released to the landlord instantly.</p>
            </div>
            <div className="card">
              <div className="icon-box" style={{ background: "#fdecec", color: "#e5484d" }}>3</div>
              <h3>Or get refunded</h3>
              <p>If the room isn&apos;t real or isn&apos;t ready by the move-in deadline, you reclaim every pesewa of your rent yourself.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="listings">
        <div className="wrap">
          <div className="section-head">
            <h2>Hostels near campus</h2>
            <p>Every booking is protected by escrow. Prices are in devnet SOL for this demo.</p>
          </div>
          <div className="demo-bar">
            Demo move-in window
            <input value={windowMinutes} onChange={(e) => setWindowMinutes(e.target.value.replace(/\D/g, ""))} />
            minutes
          </div>
          <div className="grid-3">
            {LISTINGS.map((l) => (
              <div className="listing" key={l.id}>
                <div
                  className="listing-img"
                  style={{
                    // Photo on top; if the file is missing, the gradient underneath still shows
                    backgroundImage: `linear-gradient(to top, rgba(0,0,0,.45), rgba(0,0,0,0) 60%), url(${l.image}), ${l.gradient}`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                  }}
                >
                  <span className="pill" style={{ background: "rgba(255,255,255,.2)", color: "#fff" }}>Escrow protected</span>
                </div>
                <div className="listing-body">
                  <h3>{l.name}</h3>
                  <div className="muted">{l.location}</div>
                  <div className="muted">{l.beds}</div>
                  <div className="price">{l.priceSol} SOL <span>/ semester</span></div>
                  <button
                    className="btn btn-primary"
                    style={{ marginTop: "auto" }}
                    disabled={!publicKey || busy || hasBooking(l.id)}
                    onClick={() => book(l)}
                  >
                    {!publicKey ? "Connect wallet to book" : hasBooking(l.id) ? "Rent locked ✓" : "Book with escrow"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-alt" id="bookings">
        <div className="wrap">
          <div className="section-head">
            <h2>My bookings</h2>
            <p>
              {publicKey
                ? `${totalLocked} SOL of your rent is currently protected in escrow.`
                : "Connect your wallet (set to Devnet) to see your bookings."}
            </p>
          </div>
          <div style={{ textAlign: "center" }}>
            <div className="tabs">
              <button className={`tab ${tab === "student" ? "active" : ""}`} onClick={() => setTab("student")}>As a student</button>
              <button className={`tab ${tab === "landlord" ? "active" : ""}`} onClick={() => setTab("landlord")}>As a landlord</button>
            </div>
          </div>

          {rows.length === 0 ? (
            <div className="empty">
              {tab === "student" ? "No active bookings. Book a hostel above to lock your rent." : "No rent is locked for this wallet as a landlord yet."}
            </div>
          ) : (
            rows.map(({ pubkey, state }) => {
              const left = timeLeft(state.moveInDeadline);
              return (
                <div className="booking" key={pubkey.toBase58()}>
                  <div>
                    <b>{listingName(state.listingId)}</b>
                    <div className="muted">
                      {tab === "student" ? `Landlord ${short(state.landlord)}` : `Student ${short(state.student)}`}
                    </div>
                  </div>
                  <div>
                    <b>{Number(state.amount) / LAMPORTS_PER_SOL} SOL</b>
                    <div className="muted">locked in escrow</div>
                  </div>
                  <div>
                    {left ? (
                      <span className="pill pill-lock">Move-in due in {left}</span>
                    ) : (
                      <span className="pill pill-back">Deadline passed</span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    {tab === "student" ? (
                      <>
                        <button
                          className="btn btn-green btn-sm"
                          disabled={busy}
                          onClick={() => send(confirmMoveInIx(publicKey!, state.landlord, state.listingId), "Confirm move-in")}
                        >
                          I moved in
                        </button>
                        <button
                          className="btn btn-red btn-sm"
                          disabled={busy || !!left}
                          onClick={() => send(refundIx(publicKey!, state.listingId), "Refund")}
                        >
                          Refund
                        </button>
                      </>
                    ) : (
                      <span className="pill pill-ok">Paid when student confirms</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="cta">
            <div>
              <h2>Own a hostel?</h2>
              <p>Students trust listings they can pay safely. Get your rent the moment a tenant moves in.</p>
            </div>
            <a className="btn" href="#bookings" onClick={() => setTab("landlord")}>Open landlord view</a>
          </div>
        </div>
      </section>

      <footer className="footer">
        <div className="wrap">
          <div className="footer-grid">
            <div>
              <div className="logo"><span className="logo-mark">RS</span>RentSafe</div>
              <p style={{ marginTop: 14, lineHeight: 1.6 }}>Hostel rent escrow for students, built on Solana.</p>
            </div>
            <div>
              <h4>Product</h4>
              <a href="#how">How it works</a>
              <a href="#listings">Hostels</a>
              <a href="#bookings">My bookings</a>
            </div>
            <div>
              <h4>On-chain</h4>
              <a href={`https://explorer.solana.com/address/${PROGRAM_ID.toBase58()}?cluster=devnet`} target="_blank" rel="noreferrer">Program on Explorer</a>
              <a href="https://github.com/ennsunset/rentsafe" target="_blank" rel="noreferrer">Source on GitHub</a>
            </div>
          </div>
          <div className="copy">© 2026 RentSafe. Built for the Dev3pack Solana hackathon. Devnet demo.</div>
        </div>
      </footer>

      {toast && (
        <div className="toast" onClick={() => !busy && setToast(null)}>
          {toast.text}
          {toast.sig && (
            <a href={`https://explorer.solana.com/tx/${toast.sig}?cluster=devnet`} target="_blank" rel="noreferrer">
              View transaction on Solana Explorer ↗
            </a>
          )}
        </div>
      )}
    </>
  );
}

import Providers from "./providers";
import "./globals.css";

export const metadata = {
  title: "RentSafe | Hostel rent escrow on Solana",
  description: "Students pay hostel rent into an on-chain escrow. Landlords get paid on move-in.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

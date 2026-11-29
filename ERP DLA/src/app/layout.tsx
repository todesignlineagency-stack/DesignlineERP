import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Sora, Manrope, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import { ErpFrame } from "@/components/frame";
import { buildDataset } from "@/server/data";
import type { Dataset } from "@/lib/calc";

const sora = Sora({ subsets: ["latin"], variable: "--font-sora", display: "swap" });
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-mono", display: "swap" });

export const metadata: Metadata = {
  title: "Design Line Agency · ERP",
  description:
    "Enterprise resource planning for Design Line Agency — parties, orders, receipts, cash & bank, expenses, reports, Excel import, cloud sync and recycle bin.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Server-render the ledger so the very first paint is a populated workspace.
  // A database failure must never blank the app — the client store retries and
  // shows a recoverable connection notice instead.
  let initialData: Dataset | null = null;
  try {
    initialData = (await buildDataset()) as unknown as Dataset;
  } catch {
    initialData = null;
  }

  return (
    <html lang="en" className={`${sora.variable} ${manrope.variable} ${plexMono.variable}`}>
      <body>
        <StoreProvider initialData={initialData}>
          <ErpFrame>{children}</ErpFrame>
        </StoreProvider>
      </body>
    </html>
  );
}

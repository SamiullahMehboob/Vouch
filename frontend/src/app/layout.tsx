import type { Metadata } from "next";
import { Fraunces, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { I18nProvider } from "../lib/i18n-context";
import { ThemeProvider } from "../lib/theme";
import { WalletProvider } from "../lib/wallet";
import { Navbar } from "../components/Navbar";

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const serif = Fraunces({
  subsets: ["latin"],
  variable: "--font-serif",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Delegation Ledger — Revocable, Scoped Authority",
  description:
    "Who may act on whose behalf, for what, up to what limit, until when.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      dir="ltr"
      suppressHydrationWarning
      className={`${sans.variable} ${serif.variable} ${mono.variable}`}
    >
      <body className="min-h-screen bg-canvas text-ink">
        <ThemeProvider>
          <I18nProvider>
            <WalletProvider>
              <Navbar />
              <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
                {children}
              </main>
            </WalletProvider>
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

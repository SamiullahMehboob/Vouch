"use client";
import { motion } from "framer-motion";
import Link from "next/link";
import Image from "next/image";
import { Building2, CheckCircle2, HeartPulse, Package, XCircle } from "lucide-react";
import { Button, Card } from "../components/ui";

export default function LandingPage() {
  return (
    <div className="space-y-24 pb-24">
      {/* Hero Section */}
      <section className="text-center pt-16">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex justify-center mb-6"
        >
          <Image src="/brand/vouch-logo-light.svg" alt="Vouch" width={280} height={107} className="dark:hidden" priority />
          <Image src="/brand/vouch-logo-dark.svg" alt="Vouch" width={280} height={107} className="hidden dark:block" priority />
        </motion.div>
        <motion.p 
          className="text-xl text-muted max-w-2xl mx-auto mb-10"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2 }}
        >
          Securely delegate your authority. Who may act on your behalf, for what, up to what limit, until when.
        </motion.p>
        <motion.div 
          className="flex justify-center gap-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 }}
        >
          <Link href="/connect">
            <Button className="px-8 py-3 text-lg">Connect Wallet</Button>
          </Link>
          <Link href="/use-cases">
            <Button variant="secondary" className="px-8 py-3 text-lg">Explore Use Cases</Button>
          </Link>
        </motion.div>
      </section>

      {/* Animated Hero Diagram (Client -> Delegate -> Verifier -> Blockchain) */}
      <section className="flex justify-center">
        <Card className="p-6 sm:p-8 w-full max-w-4xl bg-elevated/50">
          <div className="flex flex-col sm:flex-row justify-between items-center text-center gap-4 sm:gap-2">
            <motion.div className="space-y-2 shrink-0" animate={{ scale: [1, 1.05, 1] }} transition={{ repeat: Infinity, duration: 3 }}>
              <div className="w-14 h-14 sm:w-16 sm:h-16 bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300 rounded-full flex items-center justify-center mx-auto text-xl font-bold border border-orange-200 dark:border-orange-800">C</div>
              <p className="font-bold text-sm sm:text-base">Client</p>
            </motion.div>
            <motion.div className="w-1 h-8 sm:w-auto sm:flex-1 sm:h-1 bg-orange-400/60 dark:bg-orange-500/40 sm:mx-3 relative rounded-full" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1 }}>
               <motion.div className="hidden sm:block absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-orange-600 rounded-full" animate={{ left: ["0%", "100%"] }} transition={{ repeat: Infinity, duration: 2 }} />
            </motion.div>
            <motion.div className="space-y-2 shrink-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>
              <div className="w-14 h-14 sm:w-16 sm:h-16 bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-300 rounded-full flex items-center justify-center mx-auto text-xl font-bold border border-green-200 dark:border-green-800">D</div>
              <p className="font-bold text-sm sm:text-base">Delegate</p>
            </motion.div>
            <motion.div className="w-1 h-8 sm:w-auto sm:flex-1 sm:h-1 bg-green-500/50 dark:bg-green-500/40 sm:mx-3 relative rounded-full" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 1, duration: 1 }}>
               <motion.div className="hidden sm:block absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-green-600 rounded-full" animate={{ left: ["0%", "100%"] }} transition={{ repeat: Infinity, duration: 2, delay: 1 }} />
            </motion.div>
            <motion.div className="space-y-2 shrink-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.5 }}>
              <div className="w-14 h-14 sm:w-16 sm:h-16 bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 rounded-full flex items-center justify-center mx-auto text-xl font-bold border border-amber-200 dark:border-amber-800">V</div>
              <p className="font-bold text-sm sm:text-base">Verifier</p>
            </motion.div>
            <motion.div className="w-1 h-8 sm:w-auto sm:flex-1 sm:h-1 bg-amber-500/50 dark:bg-amber-500/40 sm:mx-3 rounded-full" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 2, duration: 1 }} />
            <motion.div className="space-y-2 shrink-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.5 }}>
              <div className="w-14 h-14 sm:w-16 sm:h-16 bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 rounded-full flex items-center justify-center mx-auto text-xl font-bold border border-purple-200 dark:border-purple-800">B</div>
              <p className="font-bold text-sm sm:text-base">Blockchain</p>
            </motion.div>
          </div>
        </Card>
      </section>

      {/* The Problem */}
      <section className="grid md:grid-cols-2 gap-8 sm:gap-12 max-w-4xl mx-auto">
        <Card className="border-red-200 bg-red-50/50 dark:border-red-900/60 dark:bg-red-900/10">
          <h3 className="text-xl font-bold mb-4 text-red-700 dark:text-red-400">The Old Way</h3>
          <ul className="space-y-3">
            <li className="flex items-center gap-2.5"><XCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" /> Paper letters can be forged</li>
            <li className="flex items-center gap-2.5"><XCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" /> Cannot be instantly verified</li>
            <li className="flex items-center gap-2.5"><XCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" /> Hard to revoke once handed out</li>
            <li className="flex items-center gap-2.5"><XCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" /> Scope of authority is often vague</li>
          </ul>
        </Card>
        <Card className="border-green-200 bg-green-50/50 dark:border-green-900/60 dark:bg-green-900/10">
          <h3 className="text-xl font-bold mb-4 text-green-700 dark:text-green-400">Vouch</h3>
          <ul className="space-y-3">
            <li className="flex items-center gap-2.5"><CheckCircle2 className="h-4 w-4 shrink-0 text-green-600 dark:text-green-400" /> Cryptographically verified</li>
            <li className="flex items-center gap-2.5"><CheckCircle2 className="h-4 w-4 shrink-0 text-green-600 dark:text-green-400" /> Instant QR code scanning</li>
            <li className="flex items-center gap-2.5"><CheckCircle2 className="h-4 w-4 shrink-0 text-green-600 dark:text-green-400" /> One-click instant revocation</li>
            <li className="flex items-center gap-2.5"><CheckCircle2 className="h-4 w-4 shrink-0 text-green-600 dark:text-green-400" /> Strict limits on uses, dates, and amounts</li>
          </ul>
        </Card>
      </section>

      {/* Scroll-driven 5-step story */}
      <section className="max-w-3xl mx-auto space-y-6">
        <h2 className="text-3xl font-serif font-bold text-center mb-10">How it works</h2>
        {[
          { title: "1. Create", desc: "Define who, what, when, and how much." },
          { title: "2. Sign", desc: "Sign cryptographically with your wallet." },
          { title: "3. Share", desc: "Share the QR code or link with your delegate." },
          { title: "4. Verify", desc: "Verifiers scan and check the blockchain instantly." },
          { title: "5. Revoke", desc: "Kill the delegation immediately if needed." }
        ].map((step, i) => (
          <motion.div 
            key={i}
            initial={{ opacity: 0, x: -30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ delay: i * 0.08 }}
            className="flex items-center gap-6 bg-surface p-6 rounded-xl border border-borderc shadow-sm"
          >
            <div className="w-12 h-12 bg-orange-100 text-orange-600 dark:bg-orange-950/60 dark:text-orange-300 rounded-full flex items-center justify-center font-bold text-xl shrink-0">
              {i + 1}
            </div>
            <div>
              <h3 className="text-xl font-bold">{step.title}</h3>
              <p className="text-muted">{step.desc}</p>
            </div>
          </motion.div>
        ))}
      </section>

      {/* Where the blockchain is used diagram */}
      <section className="text-center max-w-4xl mx-auto">
        <h2 className="text-3xl font-serif font-bold mb-8">Where the blockchain is used</h2>
        <Card className="p-6 sm:p-8">
          <p className="mb-4 text-left">We use an Avalanche Smart Contract (Fuji Testnet) only as the source of truth for statuses. We do NOT store PII on-chain.</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm text-left">
            <div className="bg-elevated p-4 rounded-lg">
              <strong className="block mb-2">Off-chain (Relayer)</strong>
              <ul className="space-y-1">
                <li>• Delegate details</li>
                <li>• Terms & limits</li>
                <li>• Plain text reasons</li>
              </ul>
            </div>
            <div className="bg-elevated p-4 rounded-lg">
              <strong className="block mb-2">Hashes (IPFS/DB)</strong>
              <ul className="space-y-1">
                <li>• Merkle root for allowlists</li>
                <li>• EIP-712 Signature</li>
              </ul>
            </div>
            <div className="bg-orange-50 dark:bg-orange-900/20 p-4 rounded-lg border border-orange-200 dark:border-orange-700">
              <strong className="block mb-2 text-orange-700 dark:text-orange-300">On-chain (Avalanche)</strong>
              <ul className="space-y-1">
                <li>• Revocation status</li>
                <li>• Usage counters</li>
                <li>• Cryptographic proofs</li>
              </ul>
            </div>
          </div>
        </Card>
      </section>

      {/* Industry Cards */}
      <section className="max-w-5xl mx-auto">
        <h2 className="text-3xl font-serif font-bold text-center mb-12">Use Cases</h2>
        <div className="grid md:grid-cols-3 gap-6">
          <Card>
            <div className="w-10 h-10 rounded-xl bg-orange-100 dark:bg-orange-950/60 text-orange-600 dark:text-orange-300 flex items-center justify-center mb-4">
              <Building2 className="h-5 w-5" />
            </div>
            <h3 className="font-bold mb-2">Corporate</h3>
            <p className="text-sm text-muted">Delegate signing authority to executives while you are on leave.</p>
          </Card>
          <Card>
            <div className="w-10 h-10 rounded-xl bg-orange-100 dark:bg-orange-950/60 text-orange-600 dark:text-orange-300 flex items-center justify-center mb-4">
              <Package className="h-5 w-5" />
            </div>
            <h3 className="font-bold mb-2">Logistics</h3>
            <p className="text-sm text-muted">Authorize a driver to collect a specific parcel from the warehouse.</p>
          </Card>
          <Card>
            <div className="w-10 h-10 rounded-xl bg-orange-100 dark:bg-orange-950/60 text-orange-600 dark:text-orange-300 flex items-center justify-center mb-4">
              <HeartPulse className="h-5 w-5" />
            </div>
            <h3 className="font-bold mb-2">Healthcare</h3>
            <p className="text-sm text-muted">Allow a family member to pick up your prescription.</p>
          </Card>
        </div>
      </section>
    </div>
  );
}

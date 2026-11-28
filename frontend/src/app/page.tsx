"use client";
import { motion } from "framer-motion";
import Link from "next/link";
import Image from "next/image";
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

      {/* Animated Hero Diagram (Client -> Delegate -> Clerk -> chain) */}
      <section className="flex justify-center">
        <Card className="p-8 w-full max-w-4xl bg-elevated/50">
          <div className="flex justify-between items-center text-center">
            <motion.div className="space-y-2" animate={{ scale: [1, 1.05, 1] }} transition={{ repeat: Infinity, duration: 3 }}>
              <div className="w-16 h-16 bg-orange-100 text-orange-700 rounded-full flex items-center justify-center mx-auto text-xl font-bold">C</div>
              <p className="font-bold">Client</p>
            </motion.div>
            <motion.div className="flex-1 h-1 bg-orange-500/30 mx-4 relative" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1 }}>
               <motion.div className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-orange-600 rounded-full" animate={{ left: ["0%", "100%"] }} transition={{ repeat: Infinity, duration: 2 }} />
            </motion.div>
            <motion.div className="space-y-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>
              <div className="w-16 h-16 bg-green-100 text-green-700 rounded-full flex items-center justify-center mx-auto text-xl font-bold">D</div>
              <p className="font-bold">Delegate</p>
            </motion.div>
            <motion.div className="flex-1 h-1 bg-green-500/30 mx-4 relative" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 1, duration: 1 }}>
               <motion.div className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-green-600 rounded-full" animate={{ left: ["0%", "100%"] }} transition={{ repeat: Infinity, duration: 2, delay: 1 }} />
            </motion.div>
            <motion.div className="space-y-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.5 }}>
              <div className="w-16 h-16 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center mx-auto text-xl font-bold">V</div>
              <p className="font-bold">Verifier</p>
            </motion.div>
            <motion.div className="flex-1 h-1 bg-amber-500/30 mx-4" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 2, duration: 1 }} />
            <motion.div className="space-y-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.5 }}>
              <div className="w-16 h-16 bg-purple-100 text-purple-700 rounded-full flex items-center justify-center mx-auto text-xl font-bold">B</div>
              <p className="font-bold">Blockchain</p>
            </motion.div>
          </div>
        </Card>
      </section>

      {/* The Problem */}
      <section className="grid md:grid-cols-2 gap-12 max-w-4xl mx-auto">
        <Card className="border-red-200 bg-red-50/50 dark:bg-red-900/10">
          <h3 className="text-xl font-bold mb-4 text-red-700 dark:text-red-400">The Old Way</h3>
          <ul className="space-y-3">
            <li>❌ Paper letters can be forged</li>
            <li>❌ Cannot be instantly verified</li>
            <li>❌ Hard to revoke once handed out</li>
            <li>❌ Scope of authority is often vague</li>
          </ul>
        </Card>
        <Card className="border-green-200 bg-green-50/50 dark:bg-green-900/10">
          <h3 className="text-xl font-bold mb-4 text-green-700 dark:text-green-400">Vouch</h3>
          <ul className="space-y-3">
            <li>✅ Cryptographically verified</li>
            <li>✅ Instant QR code scanning</li>
            <li>✅ One-click instant revocation</li>
            <li>✅ Strict limits on uses, dates, and amounts</li>
          </ul>
        </Card>
      </section>

      {/* Scroll-driven 5-step story */}
      <section className="max-w-3xl mx-auto space-y-12">
        <h2 className="text-3xl font-serif font-bold text-center mb-12">How it works</h2>
        {[
          { title: "1. Create", desc: "Define who, what, when, and how much." },
          { title: "2. Sign", desc: "Sign cryptographically with your wallet." },
          { title: "3. Share", desc: "Share the QR code or link with your delegate." },
          { title: "4. Verify", desc: "Verifiers scan and check the blockchain instantly." },
          { title: "5. Revoke", desc: "Kill the delegation immediately if needed." }
        ].map((step, i) => (
          <motion.div 
            key={i}
            initial={{ opacity: 0, x: -50 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ delay: i * 0.1 }}
            className="flex items-center gap-6 bg-surface p-6 rounded-xl border border-borderc shadow-sm"
          >
            <div className="w-12 h-12 bg-orange-100 text-orange-600 rounded-full flex items-center justify-center font-bold text-xl shrink-0">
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
        <Card className="p-8">
          <p className="mb-4 text-left">We use an Avalanche Smart Contract (Fuji Testnet) only as the source of truth for statuses. We do NOT store PII on-chain.</p>
          <div className="grid grid-cols-3 gap-4 text-sm text-left">
            <div className="bg-elevated p-4 rounded-lg">
              <strong className="block mb-2">Off-chain (Relayer)</strong>
              <ul>
                <li>• Delegate details</li>
                <li>• Terms & limits</li>
                <li>• Plain text reasons</li>
              </ul>
            </div>
            <div className="bg-elevated p-4 rounded-lg">
              <strong className="block mb-2">Hashes (IPFS/DB)</strong>
              <ul>
                <li>• Merkle root for allowlists</li>
                <li>• EIP-712 Signature</li>
              </ul>
            </div>
            <div className="bg-orange-50 dark:bg-orange-900/20 p-4 rounded-lg border border-orange-200 dark:border-orange-700">
              <strong className="block mb-2 text-orange-600 dark:text-orange-300">On-chain (Avalanche)</strong>
              <ul>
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
            <div className="text-3xl mb-4">🏢</div>
            <h3 className="font-bold mb-2">Corporate</h3>
            <p className="text-sm text-muted">Delegate signing authority to executives while you are on leave.</p>
          </Card>
          <Card>
            <div className="text-3xl mb-4">📦</div>
            <h3 className="font-bold mb-2">Logistics</h3>
            <p className="text-sm text-muted">Authorize a driver to collect a specific parcel from the warehouse.</p>
          </Card>
          <Card>
            <div className="text-3xl mb-4">🏥</div>
            <h3 className="font-bold mb-2">Healthcare</h3>
            <p className="text-sm text-muted">Allow a family member to pick up your prescription.</p>
          </Card>
        </div>
      </section>
    </div>
  );
}

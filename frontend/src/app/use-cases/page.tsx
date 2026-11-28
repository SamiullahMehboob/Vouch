"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ArrowRight } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "../../components/ui";

const STORIES = [
  { id: 1, text: "A CEO travels abroad and delegates document signing authority to the COO." },
  { id: 2, text: "A parent temporarily allows a neighbor to pick up their child from school." },
  { id: 3, text: "A patient grants their spouse read-only access to their medical records for 30 days." },
  { id: 4, text: "An elderly person lets a caregiver withdraw up to $50 per week for groceries." },
  { id: 5, text: "A founder delegates contract signing to the VP of Sales, limited to deals under $10,000." },
  { id: 6, text: "A tenant permits a friend to collect a package from the apartment concierge." },
  { id: 7, text: "A business owner authorizes an accountant to view bank statements but not transfer funds." },
  { id: 8, text: "A car owner grants a mechanic one-time authorization to renew the vehicle registration." },
  { id: 9, text: "A landlord allows a property manager to sign leases, valid for one year." },
  { id: 10, text: "A homeowner delegates temporary house access to a pet sitter while on vacation." },
  { id: 11, text: "A manager authorizes an employee to order office supplies up to $200." },
  { id: 12, text: "A board of directors grants the CFO authority to sign tax documents." },
  { id: 13, text: "An investor delegates voting rights in a DAO to a trusted proxy." },
  { id: 14, text: "A family delegates someone to make emergency medical decisions." },
  { id: 15, text: "A software lead gives a junior developer temporary access to deploy to staging." },
  { id: 16, text: "A club president lets the treasurer pay venue fees for an event." },
  { id: 17, text: "A user allows a decentralized app to trade a specific token on their behalf." },
  { id: 18, text: "A traveler grants an agency permission to book flights using their miles." },
  { id: 19, text: "A disabled veteran authorizes a helper to collect their benefits." },
  { id: 20, text: "A student allows their parent to access their university tuition bill." },
  { id: 21, text: "An author gives their agent the right to sign publishing deals in Europe." },
  { id: 22, text: "A warehouse manager authorizes a specific driver to pick up a high-value shipment." },
  { id: 23, text: "A company delegates payroll approval to HR for the month of December." },
  { id: 24, text: "A patient allows a pharmacy to request prescription refills from their doctor." },
  { id: 25, text: "A musician gives a label rights to distribute one specific album." },
  { id: 26, text: "A researcher allows a peer to access a sensitive dataset for one week." },
  { id: 27, text: "A boss lets an assistant pick up an order from the print shop." },
  { id: 28, text: "A homeowner grants a contractor permit-pulling authority for a renovation." }
];

export default function UseCasesPage() {
  const [index, setIndex] = useState(0);

  const prev = useCallback(() => {
    setIndex((i) => (i === 0 ? STORIES.length - 1 : i - 1));
  }, []);

  const next = useCallback(() => {
    setIndex((i) => (i === STORIES.length - 1 ? 0 : i + 1));
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [prev, next]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh] px-4 py-8">
      <h1 className="text-4xl font-serif font-bold mb-4 text-center">28 Real-World Use Cases</h1>
      <p className="text-muted mb-10 text-center max-w-xl">
        Explore how revocable, scoped authority works in everyday life.
      </p>

      <div
        className="relative w-full max-w-2xl bg-surface border border-borderc rounded-2xl shadow-xl overflow-hidden focus:outline-none focus:ring-2 focus:ring-orange-500"
        tabIndex={0}
      >
        <div className="flex justify-between items-center px-5 py-3.5 border-b border-borderc bg-elevated">
          <div className="text-sm font-bold text-muted">
            Use Case {index + 1} of {STORIES.length}
          </div>
          <Link
            href="/dashboard/create"
            className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline"
          >
            Create Delegation <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="p-8 sm:p-12 min-h-[220px] flex items-center justify-center text-center relative overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.div
              key={index}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.2 }}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              onDragEnd={(_, info) => {
                if (info.offset.x < -50) next();
                else if (info.offset.x > 50) prev();
              }}
              className="text-xl sm:text-2xl font-serif text-ink cursor-grab active:cursor-grabbing select-none"
            >
              {STORIES[index].text}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="flex justify-between items-center p-4 bg-elevated border-t border-borderc">
          <Button variant="secondary" onClick={prev} aria-label="Previous use case">
            <ChevronLeft className="w-4 h-4" /> Prev
          </Button>
          <div className="text-xs font-mono text-muted">
            {index + 1} / {STORIES.length}
          </div>
          <Button variant="secondary" onClick={next} aria-label="Next use case">
            Next <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <p className="mt-6 text-sm text-muted">Swipe or use ← and → arrow keys to navigate</p>
    </div>
  );
}

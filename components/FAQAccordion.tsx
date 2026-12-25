"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { faqSegments } from "@/lib/faqI18n";

interface FAQEntry {
  question: string;
  answer: string;
}

function FAQItem({ item, index }: { item: FAQEntry; index: number }) {
  const [open, setOpen] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.04 }}
      className="surface rounded-2xl overflow-hidden"
    >
      <button
        className="w-full flex items-center justify-between gap-4 px-6 py-5 text-left"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span style={{ fontSize: 15, fontWeight: 600, color: "#0A0A0A", letterSpacing: "-0.2px" }}>
          {item.question}
        </span>
        <div
          style={{
            flexShrink: 0,
            width: 26, height: 26,
            borderRadius: "50%",
            border: "1px solid rgba(0,0,0,0.12)",
            display: "flex", alignItems: "center", justifyContent: "center",
            transition: "transform 0.25s ease",
            transform: open ? "rotate(45deg)" : "rotate(0deg)",
          }}
        >
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
            <path d="M6 2v8M2 6h8" stroke="#63636B" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>
      </button>

      {/* The answer is always in the HTML so crawlers without JS can read it. */}
      <div
        inert={!open}
        style={{
          display: "grid",
          gridTemplateRows: open ? "1fr" : "0fr",
          opacity: open ? 1 : 0,
          transition: "grid-template-rows 0.25s ease, opacity 0.25s ease",
        }}
      >
        <div style={{ overflow: "hidden", minHeight: 0 }}>
          <div
            style={{
              padding: "0 24px 20px",
              borderTop: "1px solid rgba(0,0,0,0.08)",
              paddingTop: 16,
              fontSize: 14,
              color: "#63636B",
              lineHeight: 1.7,
            }}
          >
            {faqSegments(item.answer).map((seg, i) =>
              "text" in seg ? (
                seg.text
              ) : (
                <Link key={i} href={seg.href} style={{ color: "#6C63FF", fontWeight: 600 }} className="underline underline-offset-2">
                  {seg.label}
                </Link>
              ),
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export default function FAQAccordion({ items }: { items: FAQEntry[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {items.map((item, i) => (
        <FAQItem key={i} item={item} index={i} />
      ))}
    </div>
  );
}

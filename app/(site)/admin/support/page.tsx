import type { Metadata } from "next";
import { Suspense } from "react";
import SupportAdmin from "@/components/SupportAdmin";

export const metadata: Metadata = {
  title: "Support",
  robots: { index: false, follow: false },
};

export default function SupportAdminPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-16">
      <Suspense>
        <SupportAdmin />
      </Suspense>
    </main>
  );
}

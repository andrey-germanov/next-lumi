import type { Metadata } from "next";
import ContentAdmin from "@/components/content-admin/ContentAdmin";

export const metadata: Metadata = {
  title: "Content",
  robots: { index: false, follow: false },
};

export default function ContentAdminPage() {
  return (
    <main className="mx-auto w-full max-w-[1480px] px-4 py-12">
      <ContentAdmin />
    </main>
  );
}

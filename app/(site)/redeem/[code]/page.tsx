// Offer-code landing for email campaigns: https://lumi.herman-apps.com/redeem/<CODE>
// Gmail on iOS opens apps.apple.com links in its own browser, where the App
// Store redeem link only shows the app page. This page sends the user to the
// App Store's code-entry sheet with the code filled in (itms-apps:// on iOS,
// on a tap), and shows the code to copy as a fallback.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import RedeemLanding from "@/components/redeem/RedeemLanding";
import { pickRedeemLocale, redeemCopy } from "@/components/redeem/copy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

const normalize = (code: string) => decodeURIComponent(code).trim().toUpperCase();
const VALID = /^[A-Z0-9]{3,30}$/;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const code = normalize((await params).code);
  const copy = redeemCopy(pickRedeemLocale((await headers()).get("accept-language")));
  return {
    title: { absolute: `${copy.title} · ${code} · Lumi` },
    robots: { index: false, follow: false },
  };
}

export default async function RedeemPage({ params }: Props) {
  const code = normalize((await params).code);
  if (!VALID.test(code)) notFound();
  const locale = pickRedeemLocale((await headers()).get("accept-language"));
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F2F2F3] px-5 py-12">
      <RedeemLanding code={code} locale={locale} />
    </main>
  );
}

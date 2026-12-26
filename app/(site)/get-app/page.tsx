// One download link for every device: https://lumi.herman-apps.com/get-app
// iPhone and Android never see this page: next.config.ts redirects them to
// their store by User-Agent. It is shown on computers (QR code + both stores).
import type { Metadata } from "next";
import StoreButtons from "@/components/StoreButtons";
import { SITE_URL } from "@/lib/constants";
import IpadRedirect from "./IpadRedirect";

const title = "Get Lumi for iPhone and Android";
const description = "Download Lumi, the budget and expense tracker, from the App Store or Google Play.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: `${SITE_URL}/get-app` },
  robots: { index: false, follow: true },
  openGraph: { title, description, url: `${SITE_URL}/get-app` },
  twitter: { card: "summary_large_image", title, description },
};

export default function GetAppPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F2F2F3] px-5 py-12">
      <IpadRedirect />
      <div className="flex w-full max-w-[420px] flex-col items-center rounded-[24px] border border-[#ECECEE] bg-white p-8 text-center text-[#141414]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/logo/logo-512.png" alt="Lumi" width={64} height={64} className="rounded-[16px]" />
        <h1 className="mt-5 text-[26px] font-extrabold tracking-[-0.5px]">Get Lumi</h1>
        <p className="mt-2 text-[15px] text-[#63636B]">
          Scan the code with your phone. It opens the right store for iPhone or Android.
        </p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/get-app-qr.svg" alt="QR code to download Lumi" width={180} height={180} className="my-7" />
        <StoreButtons location="get_app" className="w-full justify-center" stack />
      </div>
    </main>
  );
}

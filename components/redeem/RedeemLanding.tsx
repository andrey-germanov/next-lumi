"use client";

import { useEffect, useState } from "react";
import { redeemCopy, type RedeemLocale } from "./copy";

const APP_ID = "6754805457";

export default function RedeemLanding({ code, locale }: { code: string; locale: RedeemLocale }) {
  const copy = redeemCopy(locale);
  const query = `ctx=offercodes&id=${APP_ID}&code=${encodeURIComponent(code)}`;
  const webUrl = `https://apps.apple.com/redeem?${query}`;
  // itms-apps:// always hands off to the App Store app, also from in-app
  // browsers (Gmail, Telegram) where https://apps.apple.com stays on the web.
  const appUrl = `itms-apps://apps.apple.com/redeem?${query}`;

  const [isIos, setIsIos] = useState(true);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent;
    setIsIos(/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1));
  }, []);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the code is on screen */
    }
  };

  return (
    <div className="w-full max-w-[420px] text-[#141414]">
      <div className="mb-5 flex items-center gap-2.5 px-1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/logo/logo-512.png" alt="" width={30} height={30} className="rounded-[8px]" />
        <span className="text-[19px] font-extrabold tracking-[-0.4px]">Lumi</span>
      </div>
      <div className="rounded-[24px] border border-[#ECECEE] bg-white p-6">
        <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.6px]">{copy.title}</h1>
        <div className="mt-5 rounded-[18px] bg-gradient-to-br from-[#FBEFD9] to-[#F6E6C8] px-5 py-5 text-center">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[1.6px] text-[#A8741E]">{copy.caption}</div>
          <div className="mt-1.5 font-mono text-[32px] font-extrabold tracking-[4px]">{code}</div>
          <button
            type="button"
            onClick={copyCode}
            className="mt-2 text-[14px] font-semibold text-[#7A6A4E] underline underline-offset-4"
          >
            {copied ? copy.copied : copy.copy}
          </button>
        </div>
        {isIos ? (
          <>
            <p className="mt-5 text-[15px] leading-relaxed">{copy.lead}</p>
            <a
              href={appUrl}
              className="mt-4 block rounded-[14px] bg-[#141414] px-6 py-[15px] text-center text-[16px] font-semibold text-white"
            >
              {copy.redeem}
            </a>
          </>
        ) : (
          <p className="mt-5 text-[15px] leading-relaxed">{copy.notIos}</p>
        )}
        <div className="mt-6 border-t border-[#ECECEE] pt-5">
          <div className="text-[15px] font-bold">{copy.fallbackTitle}</div>
          <p className="mt-1.5 text-[14px] leading-relaxed text-[#7A7A80]">{copy.fallback}</p>
          <a href={webUrl} className="mt-3 inline-block text-[14px] font-semibold text-[#141414] underline underline-offset-4">
            {copy.openWeb}
          </a>
        </div>
      </div>
    </div>
  );
}

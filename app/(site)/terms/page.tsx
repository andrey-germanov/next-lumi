import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { SITE_URL } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "Lumi Terms of Service.",
  alternates: {
    canonical: `${SITE_URL}/terms`,
  },
};

export default function TermsPage() {
  return (
    <>
      <Header />
      <main className="pt-24">
        <div className="mx-auto max-w-3xl px-6 py-16">
          <h1 className="text-3xl font-bold">Terms of Service</h1>
          <p className="mt-4 text-text-muted">Last updated: December 2026</p>

          <div className="prose mt-8">
            <h2>Acceptance of Terms</h2>
            <p>
              By downloading, installing, or using Lumi (&ldquo;the App&rdquo;), you agree
              to be bound by these Terms of Service. If you do not agree, do
              not use the App.
            </p>

            <h2>Description of Service</h2>
            <p>
              Lumi is a personal expense tracking application that provides AI
              receipt scanning, multi-currency expense tracking, budgeting, and
              savings goal features. The App is designed for personal financial
              management and is not intended as professional financial advice.
            </p>

            <h2>User Accounts</h2>
            <p>
              You can use Lumi without an account. In that case your financial
              records are stored on your device. If you sign in and use cloud
              sync, a copy of your data is also stored in Google Firebase so
              that it can be synced between your devices and restored. You are
              responsible for maintaining the security of your device, your
              account credentials, and any data stored within the App.
            </p>

            <h2>Subscriptions</h2>
            <p>
              Lumi offers a free tier and a premium subscription. Premium
              subscriptions are billed through the Apple App Store or Google
              Play, depending on where you bought them. You can manage or
              cancel your subscription in the account settings of that store.
              Refunds are handled by Apple or Google according to their refund
              policies.
            </p>

            <h2>AI Receipt Scanning</h2>
            <p>
              The AI receipt scanning feature provides automated extraction of
              data from receipt images. While we strive for accuracy, the
              extracted data may contain errors. You are responsible for
              verifying the accuracy of scanned data. Lumi is not liable for
              any inaccuracies in AI-extracted information.
            </p>

            <h2>Currency Conversion</h2>
            <p>
              Currency conversion rates are provided for informational and
              tracking purposes only. Rates may not reflect real-time exchange
              rates and should not be used for financial transactions or
              trading decisions.
            </p>

            <h2>Data and Privacy</h2>
            <p>
              Your use of the App is also governed by our{" "}
              <a href="/privacy">Privacy Policy</a>. It explains what is
              stored on your device, what is stored in the cloud if you use
              sync, and which data is sent to service providers when you use
              features such as AI receipt scanning or voice input.
            </p>

            <h2>Intellectual Property</h2>
            <p>
              The App, including its design, code, and content, is the
              property of Lumi and is protected by applicable intellectual
              property laws. You may not copy, modify, distribute, or reverse
              engineer any part of the App.
            </p>

            <h2>Limitation of Liability</h2>
            <p>
              Lumi is provided &ldquo;as is&rdquo; without warranties of any kind. We are
              not liable for any damages arising from your use of the App,
              including but not limited to financial decisions made based on
              data displayed in the App.
            </p>

            <h2>Changes to Terms</h2>
            <p>
              We may update these Terms from time to time. Continued use of
              the App after changes constitutes acceptance of the updated
              Terms.
            </p>

            <h2>Contact</h2>
            <p>
              Questions about these Terms? Contact us at{" "}
              <a href="mailto:ange.germanov@gmail.com">ange.germanov@gmail.com</a>.
            </p>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

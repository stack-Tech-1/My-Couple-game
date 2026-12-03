import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";
import { OPERATOR, TERMS_UPDATED } from "@/lib/legal";

export const metadata: Metadata = { title: "Refund policy", description: "How refunds for Amah Plus work, and how to ask for one." };

/** The refund policy on its own page. The same words as section 7 of the terms. */
export default function Refunds() {
  const mail = (
    <a href={`mailto:${OPERATOR.email}`} className="underline underline-offset-2">
      {OPERATOR.email}
    </a>
  );
  return (
    <LegalPage title="Refund policy" updated={TERMS_UPDATED}>
      <p>
        Amah has a free plan and a paid plan, <strong>Amah Plus</strong>. Payments are processed by <strong>Paystack</strong>, in naira. We never see or store your full card details.
      </p>
      <h2>Refunds</h2>
      <ul>
        <li>If you ask within 7 days of a payment and have played fewer than 3 Plus games since paying, we&apos;ll refund that payment in full. This applies to renewals too.</li>
        <li>One-off passes and gifted seats are not refundable.</li>
        <li>Email {mail} with your payment reference (it&apos;s on your receipt).</li>
        <li>Refunds go back the way you paid and can take up to 10 working days to arrive.</li>
        <li>Nothing here limits your rights under Nigerian consumer law.</li>
      </ul>
      <h2>Cancelling</h2>
      <ul>
        <li>Card plans renew automatically every month or year until you cancel. You can cancel any time in Settings, Amah Plus. Plus stays on until the end of the period you&apos;ve paid for, and you won&apos;t be charged again.</li>
        <li>If a payment is reversed or disputed with your bank, the Plus it paid for ends. Whenever Plus ends, nothing you&apos;ve made is deleted, and games already in progress can be finished.</li>
      </ul>
      <h2>Who we are</h2>
      <p>
        Amah is run by <strong>{OPERATOR.name}</strong>, {OPERATOR.registration}, {OPERATOR.address}. Email {mail}.
      </p>
      <p>
        The full terms are in our{" "}
        <Link prefetch={false} href="/terms#payments" className="underline underline-offset-2">
          Terms of Service
        </Link>
        .
      </p>
    </LegalPage>
  );
}

import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { MIN_AGE, OPERATOR, TERMS_UPDATED } from "@/lib/legal";

export const metadata: Metadata = { title: "18+ Notice", description: "Amah is for adults. How we check age, and what to do if someone under 18 is using it." };

export default function Adults() {
  return (
    <LegalPage title="18+ notice" updated={TERMS_UPDATED}>
      <p>
        Amah is for adults only: everyone must be {MIN_AGE} or older to use it, and gives their date of birth once before they can. We check it and never store the date
        itself, only whether the check passed.
      </p>
      <p>Amah has no sexually explicit content, and nude or sexually explicit photos, stickers and voice notes aren&apos;t allowed anywhere in it.</p>
      <p>
        Never record, screenshot or share anything private from Amah without the other person&apos;s clear consent. Sharing intimate content without consent may be a
        crime.
      </p>

      <h2>Under 18?</h2>
      <p>
        Please don&apos;t use Amah. If you know someone under {MIN_AGE} is using it, tell us at{" "}
        <a href={`mailto:${OPERATOR.email}`} className="underline underline-offset-2">{OPERATOR.email}</a> and we will remove the account.
      </p>
    </LegalPage>
  );
}

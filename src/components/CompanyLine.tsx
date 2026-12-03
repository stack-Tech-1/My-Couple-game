import Link from "next/link";
import { OPERATOR } from "@/lib/legal";

/** Who runs Amah and how to reach us: on every public page, as payment providers require. */
export function CompanyLine({ className }: { className?: string }) {
  return (
    <address className={`not-italic text-[0.8rem] leading-relaxed text-muted ${className ?? ""}`}>
      Amah is run by <strong className="font-semibold text-fg">{OPERATOR.name}</strong>, {OPERATOR.registration}. {OPERATOR.address}.{" "}
      <a href={`mailto:${OPERATOR.email}`} className="underline underline-offset-2">
        {OPERATOR.email}
      </a>
      .{" "}
      <Link prefetch={false} href="/refunds" className="underline underline-offset-2">
        Refund policy
      </Link>
      .
    </address>
  );
}

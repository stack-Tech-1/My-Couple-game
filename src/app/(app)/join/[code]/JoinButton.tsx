"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/design/Button";
import { joinRoom } from "@/lib/room/actions";
import { track } from "@/lib/analytics";

/**
 * Takes the seat. `auto`: they've just signed in from the invite page, so seat them straight
 * away (the button stays as a fallback). `then`: where to go after, e.g. the dare they were sent.
 */
export function JoinButton({ code, auto = false, then = null }: { code: string; auto?: boolean; then?: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const tried = useRef(false);

  const join = () =>
    start(async () => {
      const res = await joinRoom(code);
      if (!res.ok) return setError(res.error);
      track("room_joined", { via: auto ? "invite-page" : "link" });
      router.push(then ?? `/room/${res.data.id}`);
    });

  useEffect(() => {
    if (!auto || tried.current) return;
    tried.current = true;
    join();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  return (
    <div className="mt-10">
      <Button size="lg" variant="accent" loading={pending} iconRight="arrowRight" onClick={join}>
        Take the seat
      </Button>
      {error ? <p role="alert" className="mt-4 font-medium text-accent-ink">{error}</p> : null}
    </div>
  );
}

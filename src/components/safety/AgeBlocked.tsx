"use client";

import { useState, useTransition } from "react";
import { Button } from "@/design/Button";
import { Logo } from "@/design/Logo";
import { TextField } from "@/design/Field";
import { deleteAccount, signOut } from "@/lib/room/actions";
import { OPERATOR } from "@/lib/legal";

/** What someone whose date of birth was under 18 sees instead of Amah. */
export function AgeBlocked() {
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const sure = typed.trim().toLowerCase() === "delete";
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <Logo />
      <h1 className="display mt-8 text-[2.4rem] leading-tight">You can&apos;t use Amah.</h1>
      <p className="mt-3 text-muted">
        Amah is only for adults. If you entered your date of birth by mistake, email{" "}
        <a href={`mailto:${OPERATOR.email}`} className="underline underline-offset-2">
          {OPERATOR.email}
        </a>{" "}
        from the address on your account.
      </p>
      <Button
        className="mt-6 w-full"
        loading={pending}
        onClick={() =>
          start(async () => {
            await signOut();
            window.location.assign("/");
          })
        }
      >
        Sign out
      </Button>
      <form
        className="mt-8 flex flex-col gap-3 border-t border-line pt-6"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await deleteAccount(typed.trim().toLowerCase());
            if (!r.ok) return setError(r.error);
            window.location.assign("/?deleted=1");
          });
        }}
      >
        <TextField label='Or type "delete" to delete your account' value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        {error ? (
          <p role="alert" className="text-accent-ink">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="danger" disabled={!sure} loading={pending}>
          Delete my account
        </Button>
      </form>
    </main>
  );
}

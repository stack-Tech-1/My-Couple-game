"use client";

import { useState, useTransition } from "react";
import { Button } from "@/design/Button";
import { Modal } from "@/design/Modal";
import { toast } from "@/design/toast";
import { sendWaitingCatchup } from "@/lib/admin/actions";

/** Sends the catch-up email to older rooms still waiting, after showing exactly what it says. */
export function WaitingCatchup({ count, title, body }: { count: number; title: string; body: string }) {
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(count);
  const [pending, start] = useTransition();
  if (!left) return <p className="text-[0.85rem] text-muted">Every older waiting room has had the catch-up email.</p>;
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        Email {left} older waiting {left === 1 ? "room" : "rooms"}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Email ${left} older waiting ${left === 1 ? "room" : "rooms"}?`}
        description={`It goes to the person who made each room, where the room is more than 10 days old and their person still hasn't joined. Only to people who haven't turned emails off, and once per room, ever. ${
          left > 80 ? `80 go now; press the button again tomorrow for the other ${left - 80}.` : "They all go now."
        } This is the email:`}
      >
        <div className="rounded-[14px] border border-line bg-bg p-4">
          <p className="font-semibold">{title}</p>
          {body.split("\n\n").map((p) => (
            <p key={p} className="mt-2 text-[0.9rem] text-muted">{p}</p>
          ))}
          <p className="mt-3 text-[0.85rem] font-bold">Button: Send it on WhatsApp</p>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>Not now</Button>
          <Button
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await sendWaitingCatchup();
                if (!r.ok) return void toast.error(r.error);
                setLeft(r.data.left);
                setOpen(false);
                toast.success(`${r.data.sent} sent.`, `${r.data.skipped ? `${r.data.skipped} had turned emails off. ` : ""}${r.data.left ? `${r.data.left} left for another day.` : "That's everyone."}`);
              })
            }
          >
            {`Send to ${Math.min(80, left)} now`}
          </Button>
        </div>
      </Modal>
    </>
  );
}

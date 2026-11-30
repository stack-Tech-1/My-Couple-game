"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/design/Button";
import { Modal } from "@/design/Modal";
import { toast } from "@/design/toast";
import { deleteMyAfterDark } from "@/lib/afterdark/actions";

/** Deletes everything After Dark holds about me. Works whether After Dark is open or closed. */
export function DeleteAfterDark() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  const wipe = () =>
    start(async () => {
      const r = await deleteMyAfterDark();
      if (!r.ok) return void toast.error(r.error);
      setOpen(false);
      toast.success("Your After Dark data is deleted.");
      router.refresh();
    });

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Delete my After Dark data
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Delete your After Dark data?"
        description="This withdraws your consent and deletes your 18+ tick, heat limit, PIN, Fantasy Match picks, the cards you wrote, and every After Dark game you played, with its answers. After Dark closes for both of you. It can't be undone."
      >
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Keep it
          </Button>
          <Button variant="danger" loading={pending} onClick={wipe}>
            Delete it
          </Button>
        </div>
      </Modal>
    </>
  );
}

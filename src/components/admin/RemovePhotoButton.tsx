"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/design/Button";
import { toast } from "@/design/toast";
import { removeUserPhoto } from "@/lib/admin/actions";

/** Takes a person's profile photo down. Their mark comes back and the file is deleted. */
export function RemovePhotoButton({ userId, name }: { userId: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        const res = await removeUserPhoto(userId);
        setBusy(false);
        if (!res.ok) return toast.error(res.error);
        toast.success(`${name}'s photo removed.`);
        router.refresh();
      }}
    >
      Remove photo
    </Button>
  );
}

"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/design/Button";
import { Modal } from "@/design/Modal";
import { toast } from "@/design/toast";
import { uploadFile } from "@/lib/media/upload";
import { removeMyPhoto } from "@/lib/room/actions";

/** What we send: the circle only, as a small square. The server checks and redraws it anyway. */
const OUT = 512;
const STAGE = 280;
const MAX_ZOOM = 4;
/** Phones take big photos; anything past this is almost certainly not a photo. */
const MAX_BYTES = 25_000_000;

/** Add, change or remove your profile photo. The photo saves on its own, apart from the name form. */
export function PhotoField({ hasPhoto }: { hasPhoto: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<ImageBitmap | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > MAX_BYTES) {
      toast.error("That isn't a photo we can use. JPEG, PNG or WebP, please.");
      return;
    }
    try {
      setPicked(await createImageBitmap(file, { imageOrientation: "from-image" }));
    } catch {
      toast.error("That photo couldn't be opened. Try another one.");
    }
  }

  async function remove() {
    setBusy(true);
    const res = await removeMyPhoto();
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Photo removed. Your mark is back.");
    router.refresh();
  }

  return (
    <div className="mt-5">
      <p className="text-[0.85rem] font-semibold">Your photo</p>
      <p className="text-[0.8rem] text-muted">Only people in your rooms see it. Or skip it and use a mark below.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" icon="camera" onClick={() => input.current?.click()} disabled={busy}>
          {hasPhoto ? "Change photo" : "Add a photo"}
        </Button>
        {hasPhoto ? (
          <Button variant="ghost" size="sm" onClick={remove} loading={busy}>
            Remove photo
          </Button>
        ) : null}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label="Choose a photo" onChange={(e) => onFile(e.target.files?.[0])} />
      {picked ? (
        <Cropper
          image={picked}
          onCancel={() => {
            picked.close();
            setPicked(null);
          }}
          onDone={() => {
            picked.close();
            setPicked(null);
            toast.success("Photo saved. Everyone in your rooms sees it now.");
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

/** Drag and zoom inside a circle, then send only that square. */
function Cropper({ image, onCancel, onDone }: { image: ImageBitmap; onCancel: () => void; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  // Start centred, with the shorter side filling the circle.
  const [pos, setPos] = useState(() => {
    const b = STAGE / Math.min(image.width, image.height);
    return { x: (STAGE - image.width * b) / 2, y: (STAGE - image.height * b) / 2 };
  });
  const [saving, setSaving] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  // At zoom 1 the shorter side fills the circle.
  const base = STAGE / Math.min(image.width, image.height);
  const scale = base * zoom;
  const w = image.width * scale;
  const h = image.height * scale;
  const clamp = (p: { x: number; y: number }) => ({ x: Math.min(0, Math.max(STAGE - w, p.x)), y: Math.min(0, Math.max(STAGE - h, p.y)) });
  const at = clamp(pos);

  useEffect(() => {
    const c = canvas.current?.getContext("2d");
    if (!c) return;
    c.clearRect(0, 0, STAGE, STAGE);
    c.drawImage(image, at.x, at.y, w, h);
  }, [image, at.x, at.y, w, h]);

  function setZoomKeep(next: number) {
    // Zoom around the centre of the circle.
    const cx = (STAGE / 2 - at.x) / scale;
    const cy = (STAGE / 2 - at.y) / scale;
    const s = base * next;
    setZoom(next);
    setPos(clamp2({ x: STAGE / 2 - cx * s, y: STAGE / 2 - cy * s }, image.width * s, image.height * s));
  }
  const clamp2 = (p: { x: number; y: number }, ww: number, hh: number) => ({ x: Math.min(0, Math.max(STAGE - ww, p.x)), y: Math.min(0, Math.max(STAGE - hh, p.y)) });

  function down(e: ReactPointerEvent) {
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: at.x, py: at.y };
  }
  function move(e: ReactPointerEvent) {
    const d = drag.current;
    if (!d) return;
    setPos(clamp({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y }));
  }

  async function save() {
    setSaving(true);
    try {
      const out = document.createElement("canvas");
      out.width = OUT;
      out.height = OUT;
      const ctx = out.getContext("2d")!;
      const k = OUT / STAGE;
      ctx.drawImage(image, at.x * k, at.y * k, w * k, h * k);
      const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/jpeg", 0.9));
      if (!blob) throw new Error("That photo couldn't be prepared. Try another one.");
      await uploadFile("avatar", blob);
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That didn't upload. Try again.");
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onCancel} title="Move and zoom" description="Drag the photo to place your face in the circle.">
      <div className="flex flex-col items-center gap-4">
        <div className="relative touch-none select-none overflow-hidden rounded-[18px] bg-[#1c1416]" style={{ width: STAGE, height: STAGE }}>
          <canvas
            ref={canvas}
            width={STAGE}
            height={STAGE}
            aria-label="Your photo. Drag to move it."
            role="img"
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          />
          {/* Darken everything outside the circle. */}
          <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_200px_rgba(20,14,16,.6)] ring-2 ring-[#fbf7f1]" />
        </div>
        <label className="flex w-full max-w-[280px] items-center gap-3 text-[0.85rem] font-semibold">
          Zoom
          <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={(e) => setZoomKeep(Number(e.target.value))} className="flex-1 accent-[var(--accent)]" />
        </label>
        <p className="max-w-[280px] text-center text-[0.8rem] text-muted">Only the circle is kept, drawn again as a fresh picture. Location and other hidden details are removed.</p>
        <div className="flex gap-3">
          <Button variant="accent" onClick={save} loading={saving}>
            Use this photo
          </Button>
          <Button variant="ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
}

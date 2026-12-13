import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase/server";
import { StarterStickers } from "@/components/admin/StarterStickers";

const PER_PAGE = 400;

export default async function AdminStickers({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = Math.max(0, Math.floor(Number((await searchParams).page) || 0));
  const from = page * PER_PAGE;
  const { data, count } = await supabaseAdmin()
    .from("stickers")
    .select("id, path, animated", { count: "exact" })
    .is("room_id", null)
    .order("sort")
    .order("created_at", { ascending: false })
    .range(from, from + PER_PAGE - 1);
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  return (
    <div>
      <h1 className="display text-[2.6rem] leading-none">Stickers</h1>
      <p className="mt-2 max-w-2xl text-[0.9rem] text-muted">
        The starter pack every couple gets in the chat. Upload WebP, PNG or GIF stickers (animated ones keep moving; up to 1 MB each), or any photo and it&apos;s fitted to a 512px square.
        Only add stickers you have the right to share with everyone.
      </p>
      <StarterStickers items={(data ?? []) as { id: string; path: string; animated: boolean }[]} total={total} />
      {pages > 1 ? (
        <nav aria-label="Sticker pages" className="mt-6 flex items-center gap-4 text-[0.9rem]">
          {page > 0 ? <Link href={`/admin/stickers?page=${page - 1}`} className="font-semibold text-accent-ink">Previous</Link> : null}
          <span className="text-muted">
            Page {page + 1} of {pages}
          </span>
          {page + 1 < pages ? <Link href={`/admin/stickers?page=${page + 1}`} className="font-semibold text-accent-ink">Next</Link> : null}
        </nav>
      ) : null}
    </div>
  );
}

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { CoopLab } from "./CoopLab";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Co-op lag test", robots: { index: false, follow: false } };

/** Live co-op network test. Staging and local only: never on the live site. Signed-in people only. */
export default async function CoopLabPage({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  if (process.env.VERCEL_ENV === "production") notFound();
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    const r = (await searchParams).r;
    const back = r && /^[A-Za-z]{4}$/.test(r) ? `/lab/coop?r=${r.toUpperCase()}` : "/lab/coop";
    redirect(`/sign-in?next=${encodeURIComponent(back)}`);
  }
  const { data } = await supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
  const name = (data?.display_name as string | undefined)?.trim() || "Player";
  return <CoopLab name={name.slice(0, 32)} />;
}

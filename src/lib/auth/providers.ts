import "server-only";
import { publicEnv } from "@/lib/env";

/** Which sign-in providers are switched on in Supabase, so we never show a button that can't work. */
export async function enabledProviders(): Promise<{ google: boolean }> {
  const env = publicEnv();
  if (!env) return { google: false };
  try {
    const r = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY },
      next: { revalidate: 300 },
    });
    const s = (await r.json()) as { external?: { google?: boolean } };
    return { google: !!s.external?.google };
  } catch {
    return { google: false };
  }
}

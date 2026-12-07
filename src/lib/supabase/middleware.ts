import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy, usesNonce } from "@/lib/csp";
import { publicEnv } from "@/lib/env";

const PROTECTED = ["/room", "/onboarding", "/account", "/join", "/admin", "/solo"];
const APP_PREFIXES = [...PROTECTED, "/sign-in", "/auth", "/offline"];

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const path = request.nextUrl.pathname;
  const params = request.nextUrl.searchParams;

  // Auth links that land somewhere other than our callbacks (e.g. Supabase falling back to the
  // Site URL when a redirect isn't allow-listed) are forwarded so the sign-in still completes.
  if (!path.startsWith("/auth/")) {
    if (params.has("code")) {
      const url = request.nextUrl.clone();
      url.pathname = "/auth/callback";
      url.search = `?code=${encodeURIComponent(params.get("code")!)}&next=${encodeURIComponent(params.get("next") ?? "/room")}`;
      return NextResponse.redirect(url);
    }
    if (params.has("error_description") || params.get("error") === "access_denied") {
      const url = request.nextUrl.clone();
      url.pathname = "/sign-in";
      url.search = "?error=link";
      return NextResponse.redirect(url);
    }
  }

  const env = publicEnv();
  const nonce = usesNonce(path) ? btoa(crypto.randomUUID()) : undefined;
  const csp = contentSecurityPolicy({
    nonce,
    supabaseUrl: env?.NEXT_PUBLIC_SUPABASE_URL,
    dev: process.env.NODE_ENV === "development",
    plausible: process.env.NEXT_PUBLIC_ANALYTICS_PROVIDER === "plausible",
    tankUrl: process.env.NEXT_PUBLIC_TANK_URL,
  });
  // Next reads the nonce from here and puts it on its own scripts.
  request.headers.set("Content-Security-Policy", csp);

  let response = NextResponse.next({ request });
  const isApp = APP_PREFIXES.some((p) => path.startsWith(p));

  if (env) {
    const supabase = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    // An invite link, signed out: the invite page (who invited you and what's waiting), which has
    // sign-in on it. Link previews land there too, so they show the inviter's name.
    const invite = !user ? path.match(/^\/join\/([A-Za-z0-9]{6})\/?$/) : null;
    if (invite) {
      const url = request.nextUrl.clone();
      url.pathname = `/i/${invite[1]}`;
      url.search = params.get("dare") ? `?dare=${encodeURIComponent(params.get("dare")!)}` : "";
      response = NextResponse.redirect(url);
    } else if (!user && PROTECTED.some((p) => path.startsWith(p))) {
      const url = request.nextUrl.clone();
      url.pathname = "/sign-in";
      url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
      response = NextResponse.redirect(url);
    }
  }

  response.headers.set("Content-Security-Policy", csp);
  if (isApp) response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
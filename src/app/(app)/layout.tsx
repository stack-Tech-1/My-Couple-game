import type { Metadata } from "next";
import type { ReactNode } from "react";
import { publicEnv } from "@/lib/env";
import { NotConfigured } from "@/components/NotConfigured";
import { Providers } from "@/components/Providers";
import { ThemeSync } from "@/components/ThemeSync";
import { ActivityPing } from "@/components/ActivityPing";
import { NotificationSweep } from "@/components/NotificationSweep";
import { Suspense } from "react";
import { getMyProfile } from "@/lib/room/server";
import { NewsProvider } from "@/design/Selvedge";
import { tickerNews } from "@/lib/engage/ticker.server";
import { AgeBlocked } from "@/components/safety/AgeBlocked";
import { myAgeCheck } from "@/lib/safety/server";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!publicEnv()) return <NotConfigured />;
  const [profile, news, age] = await Promise.all([getMyProfile(), tickerNews(), myAgeCheck()]);
  return (
    <Providers>
      <ThemeSync account={profile?.theme ?? null} />
      {profile ? <ActivityPing /> : null}
      <Suspense fallback={null}>
        <NotificationSweep />
      </Suspense>
      {/* The strip under each page's title carries the admin's news inside the app. */}
      <NewsProvider news={news}>
        <div className="relative z-[1] min-h-dvh">{age === "failed" ? <AgeBlocked /> : children}</div>
      </NewsProvider>
    </Providers>
  );
}
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { inboxCounts, onlineCount, requireAdminPage } from "@/lib/admin/server";
import { healthReport } from "@/lib/admin/health";
import { AdminShell } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin" };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdminPage();
  const [c, online, health] = await Promise.all([inboxCounts(), onlineCount(), healthReport()]);
  return (
    <AdminShell inbox={c.feedback + c.suggestions + c.reports} online={online} health={health.problems.length}>
      {children}
    </AdminShell>
  );
}

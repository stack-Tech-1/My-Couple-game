import { notFound } from "next/navigation";

/** Dev-only pages (sandboxes and design mockups): never shown on the live site. */
export default function DevLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === "production" && process.env.AMAH_SANDBOX !== "1") notFound();
  return children;
}

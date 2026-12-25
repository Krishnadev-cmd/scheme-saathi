import { notFound } from "next/navigation";
import { env } from "@/lib/env";

/** The Sentry test page is a development tool: it does not exist in production. */
export default function SentryExampleLayout({ children }: { children: React.ReactNode }) {
  if (env().isProd) notFound();
  return children;
}

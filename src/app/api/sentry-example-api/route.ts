import * as Sentry from "@sentry/nextjs";
import { connection } from "next/server";
import { env } from "@/lib/env";

class SentryExampleAPIError extends Error {
  constructor(message: string | undefined) {
    super(message);
    this.name = "SentryExampleAPIError";
  }
}

// A faulty API route to test Sentry's error monitoring
export async function GET() {
  // Opt out of prerendering so the error is thrown at request time
  await connection();
  // Development tool only: in production anyone could use it to flood error alerts.
  if (env().isProd) return new Response("not found", { status: 404 });
  Sentry.logger.info("Sentry example API called");
  throw new SentryExampleAPIError(
    "This error is raised on the backend called by the example page.",
  );
}

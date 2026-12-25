// This file configures the initialization of Sentry on the server.
// The config you add here will be used whenever the server handles a request.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: "https://cc7a8aaff43b5baf98cf5b180122be76@o4512351549063168.ingest.de.sentry.io/4512351586680912",

  // Define how likely traces are sampled. Adjust this value in production, or use tracesSampler for greater control.
  tracesSampleRate: 1,

  // Chats contain age, caste, income and disability answers: never send them to Sentry.
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/options/#dataCollection
  dataCollection: { userInfo: false, cookies: false, httpBodies: [] },
});

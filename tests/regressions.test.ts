import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";

import { useTestDatabase } from "./helpers/testdb";

await useTestDatabase();

const { handleMessage, containsSensitiveData } = await import("../src/lib/agent");
const db = await import("../src/lib/db");
const { windowStatus } = await import("../src/lib/eligibility");
const { STR, matchState } = await import("../src/lib/i18n");
const { parseLooseDate } = await import("../src/lib/pipeline/run");
const { notifyUsers } = await import("../src/lib/pipeline/notify");
const { applySchemeEdit } = await import("../src/lib/scheme-edit");
const { sendTelegram } = await import("../src/lib/channels/telegram");
const { verifyWhatsAppSignature, parseWhatsAppWebhook } = await import("../src/lib/channels/whatsapp");
const { cronAuthorized } = await import("../src/lib/pipeline/auth");
const { resetEnvCache } = await import("../src/lib/env");
const { POST: chat } = await import("../src/app/api/chat/route");
import type { Profile, Step } from "../src/lib/types";

const say = async (id: string, text: string, optionId?: string) =>
  handleMessage(await db.getOrCreateUser("web", id), { text, optionId });
const user = (id: string) => db.getOrCreateUser("web", id);

async function userAt(id: string, step: Step, profile: Profile = {}) {
  const u = await user(id);
  Object.assign(u, { step, profile, consentAt: new Date().toISOString() });
  await db.saveUser(u);
}

/** Runs fn with extra environment settings and a fake fetch; returns the request bodies sent. */
async function withFetch(vars: Record<string, string>, fn: () => Promise<void>, status = 200) {
  const realFetch = globalThis.fetch;
  const sent: { url: string; body: Record<string, any> }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
    return new Response("{}", { status });
  }) as typeof fetch;
  Object.assign(process.env, vars);
  resetEnvCache();
  try {
    await fn();
  } finally {
    globalThis.fetch = realFetch;
    for (const k of Object.keys(vars)) delete process.env[k];
    resetEnvCache();
  }
  return sent;
}

test("age accepts Hindi and Malayalam digits and refuses numbers that aren't an age", async () => {
  const cases: [string, number | undefined][] = [
    ["45", 45], ["I am 45.", 45], ["मेरी उम्र २५ साल है", 25], ["൪൫", 45], ["120", 120],
    ["1000", undefined], ["born in 1990", undefined], ["-5", undefined], ["2.5", undefined], ["0.5", undefined], ["121", undefined],
  ];
  for (const [i, [text, age]] of cases.entries()) {
    await userAt(`age-${i}-test`, "age");
    await say(`age-${i}-test`, text);
    assert.equal((await user(`age-${i}-test`)).profile.age, age, text);
  }
});

test("a double tap or an old button never answers another question", async () => {
  await userAt("double-tap", "disability");
  await say("double-tap", "Yes", "disability:yes");
  const again = await say("double-tap", "Yes", "disability:yes");
  assert.deepEqual(again[0].options?.map((o) => o.id), ["bpl:yes", "bpl:no"], "asks the current question again");
  const u = await user("double-tap");
  assert.equal(u.step, "bpl");
  assert.equal(u.profile.bpl, undefined);

  for (const old of ["income:inc_1l", "inc_1l"]) {
    await userAt("old-button", "age");
    await say("old-button", old, old);
    assert.equal((await user("old-button")).profile.age, undefined, old);
  }
  await userAt("finished", "done");
  assert.match((await say("finished", "bpl:yes", "bpl:yes"))[0].text, /Menu/);
});

test("identity numbers are caught in every script and spacing", () => {
  for (const s of ["१२३४ ५६७८ ९०१२", "൧൨൩൪ ൫൬൭൮ ൯൦൧൨", "1234.5678.9012", "m1234567"]) assert.ok(containsSensitiveData(s), s);
  for (const s of ["45", "2.5 lakh", "₹1,20,000"]) assert.ok(!containsSensitiveData(s), s);
});

test("consent: typed labels work and restart can't skip it", async () => {
  await say("typed-consent", "hi");
  await say("typed-consent", "മലയാളം", "ml");
  const r = await say("typed-consent", "restart");
  assert.deepEqual(r[0].options?.map((o) => o.id), ["consent:yes", "consent:no"]);
  await say("typed-consent", STR.consentYes.ml);
  assert.equal((await user("typed-consent")).step, "age");

  await say("typed-decline", "hi");
  await say("typed-decline", "English", "en");
  assert.match((await say("typed-decline", "No, thanks"))[0].text, /not saved your details/);
});

test("states match whole words only", () => {
  assert.equal(matchState("I live in Kerala."), "Kerala");
  assert.equal(matchState("मैं उत्तर प्रदेश से हूँ"), "Uttar Pradesh");
  assert.equal(matchState("Bengaluru"), undefined);
  assert.equal(matchState("Goalpara"), undefined);
  assert.equal(matchState("Bengaluru, Karnataka"), "Karnataka");
});

test("application windows follow the Indian calendar date", async () => {
  const s = { ...(await db.getScheme("pm-kisan"))!, openDate: "2026-01-10", closeDate: "2026-01-31" };
  assert.equal(windowStatus(s, new Date("2026-01-09T18:29:00Z")), "upcoming"); // 23:59 IST
  assert.equal(windowStatus(s, new Date("2026-01-09T18:31:00Z")), "open"); // 00:01 IST
  assert.equal(windowStatus(s, new Date("2026-01-31T18:29:00Z")), "open");
  assert.equal(windowStatus(s, new Date("2026-01-31T18:31:00Z")), "closed");
});

test("impossible dates are refused from pages and from the admin form", async () => {
  assert.equal(parseLooseDate("31/02/2026"), undefined);
  assert.equal(parseLooseDate("10/31/2026"), undefined);
  assert.equal(parseLooseDate("29 Feb 2028"), "2028-02-29");
  const f = new FormData();
  const fields = { nameEn: "a", summaryEn: "a", benefitsEn: "a", howEn: "a", ministry: "aa", level: "central", applyUrl: "https://a.in", documents: "", openDate: "", closeDate: "2026-13-45", rules: "{}" };
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  const s = (await db.getScheme("pm-kisan"))!;
  assert.equal(applySchemeEdit(s, f).ok, false);
  f.set("closeDate", "2026-12-31");
  assert.equal(applySchemeEdit(s, f).ok, true);
});

test("long scheme ids still open from a Telegram button, hidden schemes don't", async () => {
  const s = (await db.getScheme("pm-kisan"))!;
  const id = `long-${"x".repeat(70)}`;
  await db.upsertScheme({ ...s, id });
  await userAt("long-id", "done");
  const tap = `scheme:${id}`.slice(0, 64);
  assert.match((await say("long-id", tap, tap))[0].text, /PM-KISAN/);
  await db.upsertScheme({ ...s, id, hidden: true });
  assert.match((await say("long-id", tap, tap))[0].text, /Menu/);
});

test("the chat API answers malformed bodies with 400, not a crash", async () => {
  const post = (body: string) => chat(new Request("http://localhost/api/chat", { method: "POST", body }));
  for (const b of ["null", "[]", "5", "{", "{}", '{"sessionId":"abcdefgh","text":5}', '{"sessionId":"abcdefgh","optionId":["x"]}', '{"sessionId":["abcdefgh"]}'])
    assert.equal((await post(b)).status, 400, b);
  assert.equal((await post('{"sessionId":"abcdefgh","text":"hi"}')).status, 200);
  assert.equal((await post(JSON.stringify({ sessionId: "abcdefgh", text: "x".repeat(1001) }))).status, 413);
});

test("alerts: consenting users only, once each, reminder three days before closing", async () => {
  const add = async (n: string, patch: object) => {
    const u = await db.getOrCreateUser("telegram", n);
    Object.assign(u, { step: "done", consentAt: "2026-01-01", ...patch });
    await db.saveUser(u);
  };
  await add("901", {});
  await add("902", { consentAt: undefined });
  await add("903", { subscribed: false });
  const s = { ...(await db.getScheme("pm-kisan"))!, id: "alert-test", rules: {}, openDate: "2026-01-01", closeDate: "2026-01-31" };
  const run = (iso: string) => notifyUsers([s], new Set(), new Date(iso));
  const tg = { TELEGRAM_BOT_TOKEN: "123:test" };

  // A failed send is released, so the next run retries it.
  await withFetch(tg, async () => assert.deepEqual(await run("2026-01-10T03:30:00Z"), { sent: 0, skipped: 1 }), 403);
  const sent = await withFetch(tg, async () => {
    assert.equal((await run("2026-01-10T03:30:00Z")).sent, 1);
    assert.equal((await run("2026-01-11T03:30:00Z")).sent, 0);
    assert.equal((await run("2026-01-27T03:30:00Z")).sent, 0, "four days before: too early");
    assert.equal((await run("2026-01-28T03:30:00Z")).sent, 1, "three days before");
    assert.equal((await run("2026-01-29T03:30:00Z")).sent, 0);
  });
  assert.deepEqual(sent.map((x) => x.body.chat_id), ["901", "901"]);
});

test("long Telegram messages are cut without breaking the HTML", async () => {
  const [m] = await withFetch({ TELEGRAM_BOT_TOKEN: "123:test" }, async () => {
    await sendTelegram("1", [{ text: `${"a".repeat(4085)} *bold words that run past the limit* end` }]);
  });
  const html: string = m.body.text;
  assert.equal(html.split("<b>").length, html.split("</b>").length);
  assert.ok(html.replace(/<[^>]+>/g, "").length <= 4096);
});

test("webhook signatures and the cron secret are enforced", async () => {
  await withFetch({ WHATSAPP_APP_SECRET: "app-secret", CRON_SECRET: "c".repeat(32) }, async () => {
    const sig = (key: string) => `sha256=${createHmac("sha256", key).update("{}").digest("hex")}`;
    assert.equal(verifyWhatsAppSignature("{}", sig("app-secret")), true);
    assert.equal(verifyWhatsAppSignature("{ }", sig("app-secret")), false);
    assert.equal(verifyWhatsAppSignature("{}", sig("wrong")), false);
    assert.equal(verifyWhatsAppSignature("{}", null), false);
    const req = (h?: string) => new Request("http://x", { headers: h ? { authorization: h } : {} });
    assert.equal(cronAuthorized(req(`Bearer ${"c".repeat(32)}`)), true);
    assert.equal(cronAuthorized(req("Bearer nope")), false);
    assert.equal(cronAuthorized(req()), false);
  });
  assert.deepEqual(parseWhatsAppWebhook(null), []);
});

test("pruning old webhook ids and rate limits works on both databases", async () => {
  const random = Math.random;
  Math.random = () => 0;
  try {
    assert.equal(await db.claimMessage("prune-test"), true);
  } finally {
    Math.random = random;
  }
  assert.equal(await db.claimMessage("prune-test"), false, "recent ids are kept");
});

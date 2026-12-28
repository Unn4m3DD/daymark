import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { eq, and, sql } from "drizzle-orm";
import { Client, Receiver } from "@upstash/qstash";
import * as push from "web-push";
import { z } from "zod";
import {
  at,
  plan,
  actual,
  trackingStart,
  restrictLogs,
  preserveDefaults,
  clock,
  dateKey,
  shift,
  validDate,
  empty,
  schema,
  respond,
  days,
  type State,
} from "./model";
const e = process.env;
const accounts = sqliteTable("accounts", {
  key: text().primaryKey(),
  createdAt: integer().notNull(),
});
const users = sqliteTable("users", {
  key: text().primaryKey(),
  rev: integer().notNull(),
  data: text({ mode: "json" }).$type<State>().notNull(),
});
const devices = sqliteTable("devices", {
  endpoint: text().primaryKey(),
  owner: text().notNull(),
  sub: text({ mode: "json" }).$type<push.PushSubscription>().notNull(),
});
const jobs = sqliteTable("jobs", {
  tag: text().primaryKey(),
  owner: text().notNull(),
  stamp: integer().notNull(),
  done: integer().notNull(),
});
async function init() {
  if (e.VERCEL && !e.TURSO_DATABASE_URL) throw Error("Missing DB");
  const client = createClient({
    url: e.TURSO_DATABASE_URL || "file:daymark.db",
    authToken: e.TURSO_AUTH_TOKEN,
  });
  await client.batch(
    [
      "CREATE TABLE IF NOT EXISTS accounts(key TEXT PRIMARY KEY, createdAt INTEGER NOT NULL)",
      "CREATE TABLE IF NOT EXISTS users(key TEXT PRIMARY KEY, rev INTEGER NOT NULL,data TEXT NOT NULL)",
      "CREATE TABLE IF NOT EXISTS devices(endpoint TEXT PRIMARY KEY,owner TEXT NOT NULL,sub TEXT NOT NULL)",
      "CREATE TABLE IF NOT EXISTS jobs(tag TEXT PRIMARY KEY,owner TEXT NOT NULL,stamp INTEGER NOT NULL,done INTEGER NOT NULL)",
    ],
    "write",
  );
  return drizzle(client);
}
let connection: ReturnType<typeof init> | undefined;
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
const res = (v: unknown, status = 200, rev?: number) =>
  Response.json(v, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      ...(rev !== undefined ? { ETag: '"' + rev + '"' } : {}),
    },
  });
const err = (error: string, status = 400) => res({ error }, status);
const sign = (v: string) =>
  createHmac("sha256", e.ACTION_SECRET!).update(v).digest("hex");
const ready = () =>
  !!(
    e.QSTASH_TOKEN &&
    e.QSTASH_CURRENT_SIGNING_KEY &&
    e.QSTASH_NEXT_SIGNING_KEY &&
    e.VAPID_PUBLIC_KEY &&
    e.VAPID_PRIVATE_KEY &&
    e.ACTION_SECRET
  );
const origin = () =>
  e.APP_ORIGIN || "https://" + e.VERCEL_PROJECT_PRODUCTION_URL;
type DB = Awaited<ReturnType<typeof init>>;
async function send(db: DB, key: string, payload: object) {
  const all = await db.select().from(devices).where(eq(devices.owner, key));
  return Promise.all(
    all.map(async (d) => {
      try {
        await push.sendNotification(d.sub, JSON.stringify(payload), {
          TTL: 600,
          vapidDetails: {
            subject: origin(),
            publicKey: e.VAPID_PUBLIC_KEY!,
            privateKey: e.VAPID_PRIVATE_KEY!,
          },
        });
        return true;
      } catch (ex: any) {
        if ([404, 410].includes(ex.statusCode))
          await db
            .delete(devices)
            .where(
              and(eq(devices.owner, key), eq(devices.endpoint, d.endpoint)),
            );
        return false;
      }
    }),
  );
}
const queue = (payload: object, when: number, tag: string) =>
  new Client({ token: e.QSTASH_TOKEN!, baseUrl: e.QSTASH_URL }).publishJSON({
    url: origin() + "/api/job",
    body: payload,
    notBefore: Math.ceil(when / 1000),
    deduplicationId: tag,
    retries: 2,
  });
async function scan(db: DB) {
  const now = Date.now(),
    date = dateKey(new Date(now));
  await db.delete(jobs).where(sql`stamp < ${now - 86400000}`);
  const accounts = await db
    .selectDistinct({ owner: devices.owner })
    .from(devices);
  for (const { owner } of accounts) {
    const u = await db.select().from(users).where(eq(users.key, owner)).get();
    if (!u) continue;
    for (const d of [date, shift(date, 1)])
      for (const b of plan(u.data, d)) {
        if (
          !b.notify ||
          u.data.actual[d]?.some((a) => a.start <= b.start && a.end >= b.end)
        )
          continue;
        for (const type of ["reminder", ...(u.data.confirm ? ["check"] : [])]) {
          const time =
            at(d, b.start) +
            (type === "check"
              ? Math.min(5, b.end - b.start - 1)
              : -u.data.lead) *
              60000;
          if (time < now - 90000 || time > now + 390000) continue;
          const tag = hash(JSON.stringify([owner, d, b, type, time]));
          const body = { owner, d, bid: b.id, tag, type, time };
          await queue(body, Math.max(time, now), tag);
        }
      }
  }
  return res({ ok: true });
}
async function task(db: DB, body: any, action?: string) {
  const { owner, d, bid, tag, type, time } = body;
  const u = await db.select().from(users).where(eq(users.key, owner)).get();
  const bs = u && plan(u.data, d);
  const b = bs?.find((x) => x.id === bid);
  if (
    !u ||
    !b ||
    !bs ||
    hash(JSON.stringify([owner, d, b, type, time])) !== tag ||
    Date.now() > at(d, b.start) + (b.end - b.start) * 60000
  )
    return res({ expired: true });
  const match = and(eq(jobs.tag, tag), eq(jobs.owner, owner));
  if (action) {
    if (!["snooze", "extend", "confirm", "skip", "dismiss"].includes(action))
      return err("Invalid action");
    const pending = await db.select().from(jobs).where(match).get();
    if (!pending || pending.done) return res({ handled: true });
    if (action === "snooze")
      await queue(
        { ...body, again: true },
        Date.now() + 300000,
        tag + "-" + Math.floor(Date.now() / 60000),
      );
    else if (["skip", "extend", "confirm"].includes(action)) {
      respond(u.data, d, b, action);
      restrictLogs(u.data, await accountStart(db, owner, Date.now()));
      if (!(await save(db, owner, u.rev, schema.parse(u.data))))
        return err("Retry", 409);
    }
    await db.update(jobs).set({ done: 1 }).where(match);
    await send(db, owner, { close: tag });
    return res({ ok: true });
  }
  if (
    (type === "reminder" && at(d, b.start) - u.data.lead * 60000 !== time) ||
    (type === "check" && !u.data.confirm) ||
    u.data.actual[d]?.some((a) => a.start <= b.start && a.end >= b.end)
  )
    return res({ ignored: true });
  const token = Buffer.from(JSON.stringify(body)).toString("base64url");
  const prior = await db.select().from(jobs).where(match).get();
  if (prior && !body.again) return res({ duplicate: true });
  await db
    .insert(jobs)
    .values({ owner, stamp: Date.now(), done: 0, tag })
    .onConflictDoUpdate({ target: jobs.tag, set: { done: 0 } });
  const result = await send(db, owner, {
    tag,
    token: token + "." + sign(token),
    title: b.title,
    message:
      clock(b.start) +
      "–" +
      clock(b.end) +
      (type === "check" ? " · On track?" : " · Coming up"),
    check: type === "check",
    extend: bs.some((a) => a.end === b.start),
  });
  return res({ sent: result.filter(Boolean).length });
}
async function accountStart(db: DB, key: string, now: number) {
  const lookup = () =>
    db.select().from(accounts).where(eq(accounts.key, key)).get();
  const existing = await lookup();
  if (existing) return existing.createdAt;
  const [legacy, stamp] = (e.LEGACY_ACCOUNT_START || "").split(":");
  const createdAt =
    legacy === key && Number(stamp) > 0 && Number(stamp) <= now
      ? Number(stamp)
      : now;
  // First request wins even when multiple devices open the same account.
  const [row] = await db
    .insert(accounts)
    .values({ key, createdAt })
    .onConflictDoNothing()
    .returning();
  return row?.createdAt ?? (await lookup())!.createdAt;
}
async function save(db: DB, key: string, rev: number, data: State) {
  const rows =
    rev === 0
      ? await db
          .insert(users)
          .values({ key, rev: 1, data })
          .onConflictDoNothing()
          .returning()
      : await db
          .update(users)
          .set({ rev: rev + 1, data })
          .where(and(eq(users.key, key), eq(users.rev, rev)))
          .returning();
  return rows[0];
}
export async function api(request: Request) {
  try {
    const received = Date.now();
    const { pathname, origin: host } = new URL(request.url);
    const [, , route, arg] = pathname.split("/");
    const method = request.method;
    if (
      method !== "GET" &&
      request.headers.get("origin") &&
      request.headers.get("origin") !== host
    )
      return err("Origin", 403);
    if (route === "job" || route === "tick") {
      if (!ready() || method !== "POST") return err("Unavailable", 403);
      const body = await request.text();
      const receiver = new Receiver({
        currentSigningKey: e.QSTASH_CURRENT_SIGNING_KEY!,
        nextSigningKey: e.QSTASH_NEXT_SIGNING_KEY!,
      });
      if (
        !(await receiver
          .verify({
            body,
            signature: request.headers.get("upstash-signature") || "",
            url: origin() + pathname,
          })
          .catch(() => false))
      )
        return err("Signature", 401);
      const db = await (connection ??= init());
      return route === "tick"
        ? await scan(db)
        : await task(db, JSON.parse(body));
    }
    if (route === "action" && ready() && method === "POST") {
      const { token, action } = await request.json();
      const [v, sig] = String(token).split(".");
      if (
        !sig ||
        !/^[a-f0-9]{64}$/.test(sig) ||
        !timingSafeEqual(Buffer.from(sig), Buffer.from(sign(v)))
      )
        return err("Expired", 403);
      return await task(
        await (connection ??= init()),
        JSON.parse(Buffer.from(v, "base64url").toString()),
        action,
      );
    }
    const uuid = request.headers
      .get("authorization")
      ?.match(/^Bearer (.+)$/i)?.[1];
    if (!z.uuidv4().safeParse(uuid).success)
      return err("UUIDv4 bearer required", 401);
    const key = hash(uuid!.toLowerCase());
    const db = await (connection ??= init());
    const [user, createdAt] = await Promise.all([
      db.select().from(users).where(eq(users.key, key)).get(),
      accountStart(db, key, received),
    ]);
    const data = user?.data ?? empty(),
      rev = user?.rev ?? 0;
    restrictLogs(data, createdAt);
    if (route === "test-push" && method === "POST" && ready()) {
      const sent = await send(db, key, {
        title: "Daymark",
        message: "Reminders are enabled on this device.",
        test: true,
        tag: "daymark-test",
      });
      return res({ sent: sent.filter(Boolean).length });
    }
    if (route === "devices") {
      if (method === "GET")
        return res({
          publicKey: ready() ? e.VAPID_PUBLIC_KEY : null,
          count: (await db.select().from(devices).where(eq(devices.owner, key)))
            .length,
        });
      const sub = await request.json();
      if (method === "DELETE") {
        await db
          .delete(devices)
          .where(
            and(eq(devices.owner, key), eq(devices.endpoint, sub.endpoint)),
          );
        return res({ ok: true });
      }
      if (method !== "POST" || !ready()) return err("Push is not configured");
      const clean = z
        .object({
          endpoint: z
            .string()
            .max(2048)
            .regex(
              /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)\//,
            ),
          keys: z.object({
            auth: z.string().max(120),
            p256dh: z.string().max(200),
          }),
        })
        .parse(sub);
      await db
        .insert(devices)
        .values({ owner: key, endpoint: clean.endpoint, sub: clean })
        .onConflictDoNothing();
      return res({ ok: true });
    }
    if (route === "state" && method === "GET")
      return res({ rev, createdAt, ...data }, 200, rev);
    if (route === "days" && validDate(arg) && method === "GET")
      return res(
        {
          rev,
          createdAt,
          date: arg,
          inherited: !data.overrides[arg],
          plan: plan(data, arg),
          actual: actual(data, arg, 1440, trackingStart(arg, createdAt)),
        },
        200,
        rev,
      );
    const field = route === "days" ? "overrides" : route;
    if (
      !["defaults", "overrides", "actual", "categories", "state"].includes(
        field,
      )
    )
      return err("Unknown route", 404);
    const record = ["defaults", "overrides", "actual"].includes(field);
    if (
      record &&
      arg &&
      !(field === "defaults" ? days.includes(arg) : validDate(arg))
    )
      return err("Invalid day");
    if (method === "GET" && field !== "state")
      return res(
        arg ? ((data as any)[field][arg] ?? []) : (data as any)[field],
        200,
        rev,
      );
    if (method !== "PUT" && !(method === "DELETE" && record && arg))
      return err("Invalid method", 405);
    const check = request.headers.get("if-match");
    if (check && check !== '"' + rev + '"' && check !== String(rev))
      return err("Schedule changed. Reload and retry.", 412);
    const input = method === "PUT" ? await request.json() : undefined;
    let next: any = structuredClone(data);
    if (field === "state") {
      if (!input || typeof input !== "object") return err("Expected state");
      const {
        rev: unused,
        createdAt: ignored,
        defaultHistory: readOnly,
        ...rest
      } = input;
      next = rest;
    } else if (record && arg) {
      if (method === "DELETE") delete next[field][arg];
      else next[field][arg] = input;
    } else next[field] = input;
    const value = schema.parse(next);
    restrictLogs(value, createdAt);
    for (const bs of Object.values(value.actual))
      for (const b of bs) b.status ??= "changed";
    for (const bs of [
      ...Object.values(value.overrides),
      ...Object.values(value.defaults),
    ])
      for (const b of bs) delete b.status;
    preserveDefaults(data, value, received);
    if (JSON.stringify(value).length > 2000000)
      return err("Schedule too large", 413);
    const saved = await save(db, key, rev, value);
    return saved
      ? res({ createdAt, rev: saved.rev, ...saved.data }, 200, saved.rev)
      : err("Reload and retry", 409);
  } catch (x) {
    if (x instanceof z.ZodError)
      return err(
        x.issues.map((i) => i.path.join(".") + " " + i.message).join(", "),
      );
    if (x instanceof SyntaxError) return err("Invalid JSON");
    return err("Service unavailable", 503);
  }
}

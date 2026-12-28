import { z } from "zod";
import { format, addDays, startOfWeek, parseISO } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
export const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const zone = "Europe/Lisbon";
export const dateKey = (date: Date) =>
  formatInTimeZone(date, zone, "yyyy-MM-dd");
export const shift = (day: string, n: number) =>
  format(addDays(parseISO(day), n), "yyyy-MM-dd");
export const monday = (day: string) =>
  format(startOfWeek(parseISO(day), { weekStartsOn: 1 }), "yyyy-MM-dd");
export const weekday = (day: string) => days[(parseISO(day).getDay() + 6) % 7];
export const clock = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, "0") +
  ":" +
  String(n % 60).padStart(2, "0");
export const minute = (s: string) =>
  Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
export const duration = (n: number) =>
  [
    Math.floor(n / 60) ? Math.floor(n / 60) + "h" : "",
    n % 60 ? (n % 60) + "m" : "",
  ]
    .join(" ")
    .trim() || "0m";
export const nowMin = (n: Date) => minute(formatInTimeZone(n, zone, "HH:mm"));
export const at = (d: string, t: number) =>
  fromZonedTime(d + "T" + clock(t) + ":00", zone).getTime();
export const validDate = (d: string) =>
  /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(+parseISO(d));
const label = z.string().trim().min(1).max(80);
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,60}$/);
export const block = z
  .strictObject({
    id: id.default(() => crypto.randomUUID()),
    title: label,
    start: z.int().min(0).max(1439),
    end: z.int().min(1).max(1440),
    category: id.optional(),
    notify: z.boolean().default(true),
    status: z.enum(["confirmed", "changed", "skipped"]).optional(),
  })
  .refine((b) => b.start < b.end, "End must follow start");
export type Block = z.infer<typeof block>;
const list = z
  .array(block)
  .max(160)
  .refine(
    (bs) => new Set(bs.map((b) => b.id)).size === bs.length,
    "Duplicate block IDs",
  )
  .transform(resolveOverlaps)
  .refine(
    (bs) => bs.length <= 160,
    "A day can contain at most 160 blocks after splitting",
  );
const dates = z.record(z.string().refine(validDate), list);
export const schema = z
  .strictObject({
    defaults: z.record(
      z.string().refine((k) => days.includes(k)),
      list,
    ),
    overrides: dates,
    actual: dates,
    categories: z
      .array(
        z.strictObject({
          id,
          name: label,
          color: z.string().regex(/^#[0-9a-f]{6}$/i),
        }),
      )
      .refine((cs) => new Set(cs.map((c) => c.id)).size === cs.length),
    lead: z.int().min(0).max(120),
    confirm: z.boolean(),
  })
  .refine(
    (s) =>
      [
        ...Object.values(s.defaults),
        ...Object.values(s.overrides),
        ...Object.values(s.actual),
      ]
        .flat()
        .every(
          (b) => !b.category || s.categories.some((c) => c.id === b.category),
        ),
    "Unknown category",
  );
export type State = z.infer<typeof schema>;
export const empty = (): State => ({
  defaults: {},
  overrides: {},
  actual: {},
  categories: [],
  lead: 10,
  confirm: true,
});
export const plan = (s: State, d: string) =>
  s.overrides[d] ?? s.defaults[weekday(d)] ?? [];
// Input order sets priority. Reserve even the IDs of later entries before
// creating fragments so existing references always identify the right block.
function resolveOverlaps(input: Block[]) {
  const sorted = [...input].sort((a, b) => a.start - b.start);
  if (sorted.every((b, i) => !i || sorted[i - 1].end <= b.start)) return sorted;
  const reserved = new Set(input.map((b) => b.id));
  return input.reduce<Block[]>((bs, b) => insertBlock(bs, b, reserved), []);
}
function fragmentId(id: string, start: number, reserved: Set<string>) {
  let n = 0;
  while (true) {
    const suffix = "-" + start + (n ? "-" + n : "");
    const candidate = id.slice(0, 60 - suffix.length) + suffix;
    if (!reserved.has(candidate)) {
      reserved.add(candidate);
      return candidate;
    }
    n++;
  }
}
export function overlay(bs: Block[], b: Block) {
  return insertBlock(bs, b, new Set([...bs.map((a) => a.id), b.id]));
}
// Only coalesce the chain touched by this gesture. Unrelated adjacent
// blocks can be intentional (for example, two separate reminders).
export function placeMovedBlock(destination: Block[], incoming: Block) {
  const ordered = overlay(destination, incoming);
  const index = ordered.indexOf(incoming);
  const matches = (a: Block) =>
    a.title === incoming.title &&
    a.category === incoming.category &&
    a.status === incoming.status;
  let first = index,
    last = index;
  while (
    first > 0 &&
    ordered[first - 1].end === ordered[first].start &&
    matches(ordered[first - 1])
  )
    first--;
  while (
    last + 1 < ordered.length &&
    ordered[last].end === ordered[last + 1].start &&
    matches(ordered[last + 1])
  )
    last++;
  if (first === last) return ordered;
  const merged = { ...ordered[first], end: ordered[last].end };
  return [...ordered.slice(0, first), merged, ...ordered.slice(last + 1)];
}
function insertBlock(bs: Block[], b: Block, reserved: Set<string>) {
  const result = bs.flatMap((a) =>
    a.end <= b.start || a.start >= b.end
      ? [a]
      : [
          ...(a.start < b.start ? [{ ...a, end: b.start }] : []),
          ...(a.end > b.end
            ? [
                {
                  ...a,
                  start: b.end,
                  id:
                    a.start < b.start
                      ? fragmentId(a.id, b.end, reserved)
                      : a.id,
                },
              ]
            : []),
        ],
  );
  return [...result, b].sort((a, b) => a.start - b.start);
}
// Include only whole minutes whose start is at or after account creation.
export function trackingStart(d: string, createdAt: number) {
  const first = new Date(Math.ceil(createdAt / 60000) * 60000);
  const day = dateKey(first);
  return d < day ? 1440 : d > day ? 0 : nowMin(first);
}
export function clip(bs: Block[], from: number, until = 1440) {
  return bs
    .filter((b) => Math.max(b.start, from) < Math.min(b.end, until))
    .map((b) => ({
      ...b,
      start: Math.max(b.start, from),
      end: Math.min(b.end, until),
    }));
}
export function restrictLogs(s: State, createdAt: number) {
  for (const [d, bs] of Object.entries(s.actual)) {
    const from = trackingStart(d, createdAt);
    if (!from) continue;
    const visible = clip(bs, from);
    if (visible.length) s.actual[d] = visible;
    else delete s.actual[d];
  }
}
export function actual(s: State, d: string, until = 1440, from = 0) {
  return clip((s.actual[d] || []).reduce(overlay, plan(s, d)), from, until);
}
export function respond(s: State, d: string, b: Block, kind: string) {
  if (kind === "extend") {
    const prev = plan(s, d).find((a) => a.end === b.start);
    if (!prev) throw Error("No adjacent block");
    s.overrides[d] = overlay(plan(s, d), {
      ...prev,
      end: Math.min(b.end, b.start + 10),
    });
    s.overrides[d] = s.overrides[d].filter(
      (a) => a.id !== prev.id || a.end > prev.end,
    );
  } else
    s.actual[d] = overlay(s.actual[d] || [], {
      ...b,
      status: kind === "skip" ? "skipped" : "confirmed",
    });
}

// A shared edge must leave both activities at least one minute long.
export function resizeBoundary(
  block: Block,
  next: Block | undefined,
  requested: number,
) {
  const limit = next && next.start === block.end ? next.end - 1 : 1440;
  return Math.max(block.start + 1, Math.min(limit, requested));
}

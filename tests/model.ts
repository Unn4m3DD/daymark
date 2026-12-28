import { test } from "node:test";
import assert from "node:assert/strict";
import {
  schema,
  plan,
  actual,
  respond,
  empty,
  at,
  placeMovedBlock,
} from "../src/model";
const d = "2027-01-04";
const a = { id: "a", title: "Gym", start: 740, end: 800, notify: true };
const b = { ...a, id: "b", title: "Lunch", start: 800, end: 815 };
function setup() {
  return schema.parse({ ...empty(), defaults: { Mon: [a, b] } });
}
test("An empty override is a deliberate day off", () => {
  const s = setup();
  s.overrides[d] = [];
  assert.deepEqual(plan(s, d), []);
  assert.deepEqual(plan(s, "2027-01-11"), [a, b]);
  delete s.overrides[d];
  assert.deepEqual(plan(s, d), [a, b]);
});
test("actual replaces only covered minutes", () => {
  const s = setup();
  s.actual[d] = [
    { ...a, title: "Call", start: 750, end: 790, status: "changed" },
  ];
  assert.deepEqual(
    actual(s, d, 795).map((a) => [a.title, a.end - a.start]),
    [
      ["Gym", 10],
      ["Call", 40],
      ["Gym", 5],
    ],
  );
});
test("extend changes one day only", () => {
  const s = setup();
  respond(s, d, b, "extend");
  assert.equal(plan(s, d)[0].end, 810);
  assert.equal(plan(s, d)[1].start, 810);
  schema.parse(s);
  assert.equal(plan(s, "2027-01-11")[0].end, 800);
});
test("appended block splits an inherited block without changing the template", () => {
  const s = setup();
  s.overrides[d] = [
    ...plan(s, d),
    { ...a, id: "call", title: "Call", start: 755, end: 770 },
  ];
  const parsed = schema.parse(s);
  const [left, call, right, lunch] = plan(parsed, d);
  assert.deepEqual(left, { ...a, end: 755 });
  assert.equal(call.title, "Call");
  assert.notEqual(right.id, a.id);
  assert.deepEqual(right, { ...a, id: right.id, start: 770 });
  assert.deepEqual(lunch, b);
  assert.deepEqual(parsed.defaults.Mon, [a, b]);
  assert.deepEqual(schema.parse(parsed), parsed);
});
test("insertion trims both edges and removes fully covered blocks", () => {
  const c = { ...b, id: "c", start: 815, end: 835 };
  const event = { ...b, id: "event", start: 790, end: 820 };
  const result = schema.parse({
    ...empty(),
    defaults: { Mon: [c, b, a, event] },
  });
  assert.deepEqual(result.defaults.Mon, [
    { ...a, end: 790 },
    event,
    { ...c, start: 820 },
  ]);
});
test("successive splits keep metadata and generate unique bounded IDs", () => {
  const full = { ...a, id: "x".repeat(60), category: "cat", notify: false };
  const first = { ...b, id: "first", start: 770, end: 780 };
  const second = { ...b, id: "x".repeat(56) + "-780", start: 745, end: 760 };
  const result = schema.parse({
    ...empty(),
    categories: [{ id: "cat", name: "Gym", color: "#3377aa" }],
    defaults: { Mon: [full, first, second] },
  });
  const fragments = result.defaults.Mon.filter((x) => x.title === a.title);
  assert.equal(fragments.length, 3);
  assert.ok(fragments.every((x) => x.category === "cat" && !x.notify));
  assert.deepEqual(schema.parse(result), result);
});
test("duplicate IDs are still rejected", () => {
  assert.throws(() => schema.parse({ ...empty(), defaults: { Mon: [a, a] } }));
});
test("Lisbon summer time", () =>
  assert.equal(at("2027-07-01", 720), Date.parse("2027-07-01T11:00:00Z")));

import { trackingStart, restrictLogs, clip } from "../src/model";
test("Creation during a block restricts planned, assumed and confirmed minutes", () => {
  const created = Date.parse("2027-01-04T12:30:41Z");
  const from = trackingStart(d, created);
  assert.equal(from, 751);
  const s = setup();
  assert.deepEqual(actual(s, d, 750, from), []);
  assert.equal(actual(s, d, 760, from)[0].start, 751);
  assert.equal(clip(plan(s, d), from)[0].start, 751);
  s.actual[d] = [{ ...a, status: "confirmed" }];
  s.actual["2027-01-03"] = [a];
  restrictLogs(s, created);
  assert.equal(s.actual[d][0].start, 751);
  assert.equal(s.actual["2027-01-03"], undefined);
  assert.deepEqual(
    actual(s, "2026-12-28", 1440, trackingStart("2026-12-28", created)),
    [],
  );
  assert.equal(trackingStart("2027-01-05", created), 0);
  assert.equal(plan(s, d)[0].start, 740);
});
test("Lisbon cutoff includes exact minute and rolls through midnight", () => {
  assert.equal(
    trackingStart("2027-07-07", Date.parse("2027-07-07T10:00:00Z")),
    660,
  );
  assert.equal(
    trackingStart("2027-07-07", Date.parse("2027-07-07T22:59:01Z")),
    1440,
  );
});

test("moving or resizing joins either end and keeps the first reminder", () => {
  const right = { ...a, id: "right", start: 800, end: 845, notify: false };
  for (const [existing, incoming] of [
    [a, right],
    [right, a],
  ]) {
    assert.deepEqual(placeMovedBlock([existing], incoming), [
      { ...a, end: 845 },
    ]);
  }
  assert.deepEqual(placeMovedBlock([right], { ...a, end: 815 }), [
    { ...a, end: 845 },
  ]);
});
test("bridging a gap merges the chain without merging unrelated blocks", () => {
  const right = { ...a, id: "right", start: 820, end: 850 };
  const bridge = { ...a, id: "bridge", start: 800, end: 820 };
  const one = { ...b, start: 860, end: 900 },
    two = { ...b, id: "two", start: 900, end: 940 };
  assert.deepEqual(placeMovedBlock([a, right, one, two], bridge), [
    { ...a, end: 850 },
    one,
    two,
  ]);
});
test("different activities, categories, statuses and gaps stay separate", () => {
  for (const next of [
    b,
    { ...b, title: a.title, category: "other" },
    { ...b, title: a.title, status: "confirmed" as const },
    { ...b, title: a.title, start: 801 },
  ]) {
    assert.deepEqual(placeMovedBlock([a], next), [a, next]);
  }
});
test("resizing over an intervening block rejoins the split pieces", () => {
  const split = placeMovedBlock([a], { ...b, start: 755, end: 770 });
  assert.deepEqual(placeMovedBlock(split.slice(1), { ...split[0], end: 770 }), [
    a,
  ]);
});

import { resizeBoundary } from "../src/model";
test("moving a shared boundary leaves both tasks at least one minute", () => {
  assert.equal(resizeBoundary(a, b, 780), 780);
  assert.equal(resizeBoundary(a, b, 807), 807);
  assert.equal(resizeBoundary(a, b, 830), 814);
  assert.equal(resizeBoundary(a, b, 700), 741);
  assert.equal(resizeBoundary(a, undefined, 1500), 1440);
});

import { preserveDefaults } from "../src/model";
function upload(s: ReturnType<typeof empty>, title: string, timestamp: string) {
  const next = schema.parse({
    ...s,
    defaults: {
      Mon: [{ ...a, title, start: 0, end: 1440 }],
      Sun: [{ ...b, title }],
    },
  });
  preserveDefaults(s, next, Date.parse(timestamp));
  return next;
}
test("a new default never fills past weeks or elapsed time on the upload date", () => {
  const s = upload(empty(), "Work", "2027-01-04T10:20:15Z");
  assert.deepEqual(plan(s, "2026-12-28"), []);
  assert.deepEqual(plan(s, "2027-01-03"), []);
  assert.equal(plan(s, d)[0].start, 621);
  assert.equal(plan(s, "2027-01-11")[0].start, 0);
  assert.equal(plan(s, "2027-01-10")[0].title, "Work");
});
test("multiple changes preserve elapsed minutes, weekly history and overrides", () => {
  const s = setup();
  s.overrides[d] = [];
  const first = upload(s, "First", "2027-01-04T12:45:00Z");
  const second = upload(first, "Second", "2027-01-04T13:45:00Z");
  assert.deepEqual(plan(second, d), []);
  delete second.overrides[d];
  assert.deepEqual(
    plan(second, d).map((b) => [b.start, b.end, b.title]),
    [
      [740, 765, "Gym"],
      [765, 825, "First"],
      [825, 1440, "Second"],
    ],
  );
  const third = upload(second, "Third", "2027-01-19T13:45:00Z");
  assert.deepEqual(plan(third, "2026-12-28"), [a, b]);
  assert.deepEqual(plan(third, d), plan(second, d));
  assert.equal(plan(third, "2027-01-18")[0].title, "Second");
  assert.equal(plan(third, "2027-01-25")[0].title, "Third");
  assert.equal(plan(third, "2027-01-17")[0].title, "Second");
  assert.equal(plan(third, "2027-01-24")[0].title, "Third");
  assert.deepEqual(schema.parse(third), third);
});
test("summer midnight keeps yesterday intact and does not split unchanged spans", () => {
  const s = upload(empty(), "A", "2027-07-04T22:59:55Z");
  assert.equal(plan(s, "2027-07-05")[0].start, 0);
  const next = upload(s, "A", "2027-07-05T16:00:00Z");
  assert.equal(plan(next, "2027-07-05").length, 1);
  assert.deepEqual(plan(next, "2027-07-04"), []);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  schema,
  plan,
  actual,
  respond,
  empty,
  at,
  overlay,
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
test("overlap invalid", () =>
  assert.throws(() =>
    schema.parse({ ...empty(), defaults: { Mon: [a, { ...b, start: 780 }] } }),
  ));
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

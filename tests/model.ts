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

import assert from "node:assert/strict";
import test from "node:test";
import { incidentAction, releaseProblem } from "../scripts/release-health.mjs";

const failed = { failed: true, attempt: 1, url: "https://example.com/failed" };
const now = Date.parse("2026-11-28T00:00:00Z");
const issue = { createdAt: "2026-11-27T00:00:00Z", alerted: true };

test("alerts on a repeated failure, not the first attempt", () => {
  assert.equal(releaseProblem([failed], null, null, now), null);
  assert.match(releaseProblem([failed, failed], null, null, now), /failed again/);
  assert.match(releaseProblem([{ ...failed, attempt: 2 }], null, null, now), /failed again/);
});

test("gives an update a day to pass and a merged update two days to ship", () => {
  const early = "2026-11-27T00:00:01Z";
  const url = "https://example.com/pr";
  assert.equal(releaseProblem([], { createdAt: early, url }, null, now), null);
  assert.match(releaseProblem([], { createdAt: issue.createdAt, url }, null, now), /still blocked/);
  assert.equal(releaseProblem([], null, { mergedAt: issue.createdAt, url }, now), null);
  assert.match(releaseProblem([], null, { mergedAt: "2026-11-26T00:00:00Z", url }, now), /has not been released/);
});

test("sends one alert and requires a newer actual publish for recovery", () => {
  assert.equal(incidentAction(null, "blocked"), "open");
  assert.equal(incidentAction({ ...issue, alerted: false }, "blocked"), "alert");
  assert.equal(incidentAction({ ...issue, alerted: false }, null), "dismiss");
  assert.equal(incidentAction(issue, "blocked", "2026-11-28T00:00:00Z"), null);
  assert.equal(incidentAction(issue, null), null);
  assert.equal(incidentAction(issue, null, "2026-11-27T00:00:00Z"), null);
  assert.equal(incidentAction(issue, null, "2026-11-28T00:00:00Z"), "recover");
});

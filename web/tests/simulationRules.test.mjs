import test from "node:test";
import assert from "node:assert/strict";
import {
  ROUTE_LENGTH_METERS,
  clampRouteDistance,
  getRouteProgress,
  isOncomingLane,
  routeMetersFromLegacyDistance,
} from "../app/components/simulationRules.js";

test("route length is exactly one international mile", () => {
  assert.equal(ROUTE_LENGTH_METERS, 1609.344);
  assert.ok(Math.abs(ROUTE_LENGTH_METERS * 3.28084 - 5280) < 0.001, "route should display 5,280 feet within rounding tolerance");
});

test("legacy scenario coordinates map to the one-mile route", () => {
  assert.equal(routeMetersFromLegacyDistance(2800), ROUTE_LENGTH_METERS);
  assert.equal(routeMetersFromLegacyDistance(0), 0);
});

test("route distance never exceeds the start or finish", () => {
  assert.equal(clampRouteDistance(-5), 0);
  assert.equal(clampRouteDistance(800), 800);
  assert.equal(clampRouteDistance(2000), ROUTE_LENGTH_METERS);
});

test("progress is bounded and reaches 100 percent at one mile", () => {
  assert.equal(getRouteProgress(0), 0);
  assert.equal(getRouteProgress(ROUTE_LENGTH_METERS), 100);
  assert.equal(getRouteProgress(ROUTE_LENGTH_METERS * 2), 100);
  assert.equal(getRouteProgress(-10), 0);
});

test("opposing traffic is identified only in lanes zero and one", () => {
  assert.equal(isOncomingLane(0), true);
  assert.equal(isOncomingLane(1), true);
  assert.equal(isOncomingLane(2), false);
  assert.equal(isOncomingLane(3), false);
});

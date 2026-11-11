import assert from "node:assert/strict";
import { test } from "node:test";
import { shipSymbolSvg } from "../src/lib/ship-symbols.ts";

test("circles-only draws two concentric rings without hull, lines or a second SVG when dimensions exist", () => {
  const markup = shipSymbolSvg("circles-only", true);
  assert.equal(markup, shipSymbolSvg("circles-only", false));
  assert.equal((markup.match(/<svg\b/g) ?? []).length, 1);
  assert.doesNotMatch(markup, /<(?:path|line|polyline|polygon|rect)\b/);
  const circles = [...markup.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/g)];
  assert.ok(circles.length >= 2);
  assert.deepEqual([...new Set(circles.map((circle) => `${circle[1]},${circle[2]}`))], ["50,50"]);
  assert.equal(new Set(circles.map((circle) => circle[3])).size, 2);
});

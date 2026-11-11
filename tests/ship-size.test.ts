import assert from "node:assert/strict";
import { test } from "node:test";
import { isShipDimension, shipDimensions, shipMapSize, shipModelScale } from "../src/lib/ship-size.ts";

const measured = { shipLengthM: 100, shipWidthM: 20, shipSize: 3, shipManualScale: false };

test("real map dimensions use metres at the ship, including sub-pixel hulls without fabricated enlargement", () => {
  assert.deepEqual(shipMapSize(measured, 0.5), { widthPx: 40, lengthPx: 200, scale: 1, measured: true, mode: "true" });
  const small = shipMapSize(measured, 1000);
  assert.equal(small.widthPx, 0.02);
  assert.equal(small.lengthPx, 0.1);
  assert.equal(small.scale, 1, "A remembered manual multiplier must not affect true size.");
});

test("zoom and latitude can change screen size while preserving the same ground dimensions", () => {
  for (const metresPerPixel of [100, 20, 1, 0.5, 0.05]) {
    const size = shipMapSize(measured, metresPerPixel);
    assert.ok(Math.abs(size.widthPx * metresPerPixel - 20) < 1e-10);
    assert.ok(Math.abs(size.lengthPx * metresPerPixel - 100) < 1e-10);
  }
});

test("manual size remains readable and zoom-independent, preserves proportions and cannot grow through extreme aspect ratios", () => {
  const settings = { ...measured, shipManualScale: true };
  assert.deepEqual(shipMapSize(settings, 1), shipMapSize(settings, 100));
  const size = shipMapSize(settings, 1);
  assert.equal(size.lengthPx * size.scale, 144);
  assert.ok(Math.abs(size.widthPx / size.lengthPx - 0.2) < 1e-10);
  const wide = shipMapSize({ ...settings, shipLengthM: 0.1, shipWidthM: 1000, shipSize: 999 }, 1);
  assert.equal(wide.widthPx * wide.scale, 192);
});

test("turning manual scaling off restores real dimensions without overwriting measurements or the remembered multiplier", () => {
  const manual = { ...measured, shipManualScale: true };
  const snapshot = { ...manual };
  const real = shipMapSize({ ...manual, shipManualScale: false }, 2);
  assert.equal(real.lengthPx, 50);
  assert.equal(real.widthPx, 10);
  assert.equal(real.scale, 1);
  assert.deepEqual(manual, snapshot);
  assert.equal(shipMapSize(manual, 2).scale, 3);
});

test("missing dimensions keep an explicitly symbolic marker and malformed measurements cannot be treated as real size", () => {
  const missing = { ...measured, shipLengthM: null, shipWidthM: null };
  assert.equal(shipDimensions(missing), null);
  assert.equal(shipMapSize(missing, 1).mode, "symbol");
  assert.equal(shipMapSize({ ...missing, shipManualScale: true, shipSize: 2 }, 1).scale, 2);
  for (const invalid of [null, 0, -1, NaN, Infinity, "100", 1001]) assert.equal(isShipDimension(invalid), false);
  for (const invalid of [0, -1, NaN, Infinity]) assert.notEqual(shipMapSize(measured, invalid).mode, "true");
});

test("model horizontal extents match the entered metres and discard manual magnification when it is disabled", () => {
  const real = shipModelScale(measured, 2, 8);
  assert.equal(real.x * 2, 20);
  assert.equal(real.z * 8, 100);
  const manual = shipModelScale({ ...measured, shipManualScale: true }, 2, 8);
  assert.equal(manual.x, real.x * 3);
  assert.equal(manual.z, real.z * 3);
  assert.deepEqual(shipModelScale({ ...measured, shipLengthM: null }, 2, 8), { x: 12, y: 12, z: 12 });
});

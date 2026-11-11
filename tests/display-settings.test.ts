import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_DISPLAY_SETTINGS, normalizeDisplaySettings, parseDisplaySettings } from "../src/lib/display-settings.ts";

test("missing, malformed and non-object preferences keep the original display defaults", () => {
  for (const value of [null, "", "{broken", "null", "[]", "42"]) {
    assert.deepEqual(parseDisplaySettings(value), DEFAULT_DISPLAY_SETTINGS);
  }
});

test("partial saved preferences preserve valid choices and fill defaults for new settings", () => {
  assert.deepEqual(parseDisplaySettings('{"shipSize":2,"trackColor":"#20C9FF","trackVisible":false}'), {
    ...DEFAULT_DISPLAY_SETTINGS, shipSize: 2, shipManualScale: true, trackColor: "#20c9ff", trackVisible: false,
  });
});

test("invalid persisted values cannot produce enormous symbols, invisible layers or invalid colors", () => {
  const result = normalizeDisplaySettings({
    shipSize: 999, trackWidth: -9, trackOpacity: -1, depthOpacity: 8,
    trackColor: "url(https://example.test)", trackPoints: 100000000,
    courseMinutes: -2, trackVisible: "false", courseVisible: 0,
  });
  assert.deepEqual(result, {
    ...DEFAULT_DISPLAY_SETTINGS, shipSize: 4, shipManualScale: true, trackWidth: 1, trackOpacity: 0.2, depthOpacity: 1,
  });
  assert.equal(normalizeDisplaySettings({ shipSize: NaN, trackWidth: Infinity }).shipSize, 1);
  assert.equal(normalizeDisplaySettings({ shipSize: NaN, trackWidth: Infinity }).trackWidth, 3);
});

test("saved real dimensions and an explicit manual toggle survive normalization independently", () => {
  const settings = normalizeDisplaySettings({ shipLengthM: 123.4, shipWidthM: 23.5, shipSize: 3, shipManualScale: false });
  assert.equal(settings.shipLengthM, 123.4);
  assert.equal(settings.shipWidthM, 23.5);
  assert.equal(settings.shipSize, 3);
  assert.equal(settings.shipManualScale, false);
  assert.deepEqual(normalizeDisplaySettings({ ...settings, shipManualScale: true }), { ...settings, shipManualScale: true });
  for (const invalid of [0, -1, Infinity, NaN, 1001, "100", null]) {
    assert.equal(normalizeDisplaySettings({ shipLengthM: invalid }).shipLengthM, null);
    assert.equal(normalizeDisplaySettings({ shipWidthM: invalid }).shipWidthM, null);
  }
});

test("symbol choice is whitelisted, persists with existing dimensions, and old preferences keep the original vessel", () => {
  for (const shipSymbol of ["ship", "outline", "double-circle", "circles-only", "cross", "triangle"] as const) {
    const settings = parseDisplaySettings(JSON.stringify({ shipSymbol, shipLengthM: 120, shipWidthM: 24, shipManualScale: false, shipSize: 3 }));
    assert.equal(settings.shipSymbol, shipSymbol);
    assert.equal(settings.shipLengthM, 120);
    assert.equal(settings.shipWidthM, 24);
    assert.equal(settings.shipManualScale, false);
    assert.equal(settings.shipSize, 3);
  }
  for (const shipSymbol of [null, false, 3, {}, "", "unknown", "constructor", '<svg onload="alert(1)">']) {
    assert.equal(normalizeDisplaySettings({ shipSymbol }).shipSymbol, "ship");
  }
  assert.equal(parseDisplaySettings('{"shipLengthM":120,"shipWidthM":24}').shipSymbol, "ship");
});

test("legacy heading-line preferences are discarded while motion-vector and vessel settings remain", () => {
  const saved = parseDisplaySettings('{"courseVisible":true,"courseMinutes":12,"speedVectorVisible":true,"shipSymbol":"circles-only","shipLengthM":120,"shipWidthM":24}');
  assert.equal(Object.hasOwn(saved, "courseVisible"), false);
  assert.equal(Object.hasOwn(saved, "courseMinutes"), false);
  assert.equal(saved.speedVectorVisible, true);
  assert.equal(saved.shipSymbol, "circles-only");
  assert.equal(saved.shipLengthM, 120);
  assert.equal(saved.shipWidthM, 24);
});

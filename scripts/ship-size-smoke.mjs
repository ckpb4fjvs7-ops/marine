import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";

const url = "http://127.0.0.1:8080/?survey=abdullah";
const output = resolve("test-results/ship-size");
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : process.platform === "win32" ? { channel: "msedge" } : {}) });
const results = [];
try {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    const name = viewport.width > 1000 ? "desktop" : "mobile";
    const context = await browser.newContext({ viewport });
    await context.addInitScript(() => {
      localStorage.setItem("own-ship-name", "SHIP DIMENSIONS TEST");
      localStorage.setItem("own-ship-terms", "1");
      if (!localStorage.getItem("marine360-display-settings-v1")) localStorage.setItem("marine360-display-settings-v1", JSON.stringify({ shipSize: 2, courseVisible: true, courseMinutes: 12 }));
      let gps;
      Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
        watchPosition(success) { gps = success; return 1; }, clearWatch() { gps = null; },
      } });
      window.__shipSizeGps = (lat, lng, heading) => gps?.({ coords: { latitude: lat, longitude: lng, heading, speed: 6.173333, accuracy: 1 }, timestamp: Date.now() });
      let leaflet;
      Object.defineProperty(window, "L", { configurable: true, get: () => leaflet, set: (value) => {
        leaflet = value;
        value.Map.addInitHook(function () { window.__shipSizeMap = this; });
      } });
      window.__shipSizeState = () => {
        const map = window.__shipSizeMap;
        const root = document.querySelector(".ship-pin");
        const rotation = root?.querySelector(".ship-rot");
        const svg = rotation?.querySelector("svg");
        const fix = root?.querySelector(".ship-fix");
        if (!map || !svg || !fix) return null;
        let marker;
        let headingLinePresent = false;
        map.eachLayer((layer) => {
          if (layer.getElement?.() === root) marker = layer;
          if (layer instanceof leaflet.Polyline && layer.options.color === "#a43d77") headingLinePresent = true;
        });
        if (!marker) return null;
        const box = map.getContainer().getBoundingClientRect();
        const dot = fix.getBoundingClientRect();
        const center = [dot.left + dot.width / 2 - box.left, dot.top + dot.height / 2 - box.top];
        const angle = new DOMMatrix(getComputedStyle(rotation).transform);
        const svgStyle = getComputedStyle(svg);
        const scale = new DOMMatrix(svgStyle.transform);
        const width = parseFloat(svgStyle.width) * Math.hypot(scale.a, scale.b);
        const length = parseFloat(svgStyle.height) * Math.hypot(scale.c, scale.d);
        const endpoint = (x, y) => map.containerPointToLatLng(leaflet.point(center[0] + x, center[1] + y));
        const along = map.distance(endpoint(angle.c * length / 2, angle.d * length / 2), endpoint(-angle.c * length / 2, -angle.d * length / 2));
        const across = map.distance(endpoint(angle.a * width / 2, angle.b * width / 2), endpoint(-angle.a * width / 2, -angle.b * width / 2));
        const ll = marker.getLatLng();
        const markerBox = rotation.querySelector(".ship-choice-marker")?.getBoundingClientRect();
        return {
          mode: root.dataset.shipSizeMode, lengthPx: length, widthPx: width, lengthM: along, widthM: across,
          symbol: root.dataset.shipSymbol, svgCount: rotation.querySelectorAll("svg").length,
          headingLinePresent, dotVisible: getComputedStyle(fix).opacity !== "0",
          markerWidthPx: markerBox?.width ?? null, markerLengthPx: markerBox?.height ?? null,
          // Allow one CSS layout quantum when checking actual rendered dimensions at low zoom.
          metresPerPixel: map.distance(ll, map.unproject(map.project(ll).add([1, 0]))),
          position: [ll.lat, ll.lng], zoom: map.getZoom(), bearing: map.getBearing?.() ?? 0,
          centered: Math.hypot(center[0] - box.width / 2, center[1] - box.height / 2),
          saved: JSON.parse(localStorage.getItem("marine360-display-settings-v1") || "{}"),
        };
      };
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const enter = async () => {
      await page.getByRole("button", { name: "ابدأ الملاحة", exact: true }).click({ timeout: 60000 });
      await page.locator(".startup-splash").waitFor({ state: "detached" });
      await page.waitForFunction(() => window.__shipSizeState?.() != null);
    };
    const setting = page.getByRole("tab", { name: "setting", exact: true });
    const manual = page.getByLabel("التحجيم اليدوي للسفينة", { exact: true });
    const multiplier = page.getByLabel("حجم السفينة على الخريطة والنموذج", { exact: true });
    const symbol = page.getByLabel("رمز السفينة", { exact: true });
    async function chooseSymbol(id) {
      await symbol.selectOption(id);
      await page.waitForFunction((value) => {
        const state = window.__shipSizeState?.();
        const image = document.querySelector('img[alt^="معاينة رمز"]');
        return state?.symbol === value && state.saved.shipSymbol === value && image?.complete && image.naturalWidth > 0;
      }, id);
    }
    async function assertTrueSize() {
      await page.waitForFunction(() => window.__shipSizeState?.()?.mode === "true");
      const state = await page.evaluate(() => window.__shipSizeState());
      const tolerance = 0.03 * state.metresPerPixel + 0.03;
      assert.ok(Math.abs(state.lengthM - 120) <= tolerance, `Rendered length ${state.lengthM}, expected 120m (${tolerance}m tolerance)`);
      assert.ok(Math.abs(state.widthM - 24) <= tolerance, `Rendered width ${state.widthM}, expected 24m (${tolerance}m tolerance)`);
      return state;
    }
    async function assertPureCircles() {
      await page.waitForFunction(() => window.__shipSizeState?.()?.symbol === "circles-only");
      const state = await page.evaluate(() => window.__shipSizeState());
      assert.equal(state.svgCount, 1);
      assert.equal(state.dotVisible, false);
      assert.equal(state.headingLinePresent, false);
      assert.equal(state.widthPx, state.lengthPx);
      assert.equal(state.saved.shipLengthM, 120);
      assert.equal(state.saved.shipWidthM, 24);
      const geometry = await page.locator(".ship-pin .ship-rot > svg").evaluate((element) => ({
        extraShapes: element.querySelectorAll("path,line,rect,polyline,polygon").length,
        radii: [...new Set([...element.querySelectorAll("circle")].map((circle) => circle.getAttribute("r")))],
        centers: [...new Set([...element.querySelectorAll("circle")].map((circle) => `${circle.getAttribute("cx")},${circle.getAttribute("cy")}`))],
      }));
      assert.equal(geometry.extraShapes, 0);
      assert.equal(geometry.radii.length, 2);
      assert.deepEqual(geometry.centers, ["50,50"]);
      return state;
    }
    assert.equal((await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 }))?.status(), 200);
    await enter();
    await setting.click();
    assert.equal(await manual.isChecked(), true, "The previous manual size must survive migration.");
    assert.equal((await page.evaluate(() => window.__shipSizeState())).widthPx, 96);
    assert.equal(await symbol.locator("option").count(), 6);
    assert.equal(await symbol.inputValue(), "ship");
    await chooseSymbol("double-circle");
    const unmeasuredCircle = await page.evaluate(() => window.__shipSizeState());
    assert.equal(unmeasuredCircle.widthPx, unmeasuredCircle.lengthPx);
    assert.equal(unmeasuredCircle.svgCount, 1);
    await chooseSymbol("ship");
    await page.getByLabel("طول السفينة بالمتر", { exact: true }).fill("0");
    await page.getByLabel("عرض السفينة بالمتر", { exact: true }).fill("24");
    await page.getByRole("button", { name: "تطبيق الأبعاد الحقيقية", exact: true }).click();
    assert.match(await page.getByRole("alert").innerText(), /أدخل طولًا وعرضًا/);
    assert.equal((await page.evaluate(() => window.__shipSizeState())).saved.shipLengthM, null);
    await page.getByLabel("طول السفينة بالمتر", { exact: true }).fill("120");
    await page.getByRole("button", { name: "تطبيق الأبعاد الحقيقية", exact: true }).click();
    assert.equal(await manual.isChecked(), false);
    assert.equal(await multiplier.isDisabled(), true);
    await assertTrueSize();

    await page.getByRole("tab", { name: "Sensors & connections", exact: true }).click();
    await page.getByRole("button", { name: "Own ship GPS", exact: true }).click();
    await page.evaluate(() => window.__shipSizeGps(29.82, 48.46, 0));
    await page.getByRole("button", { name: "GTS", exact: true }).click();
    await setting.click();
    const scales = [];
    for (const zoom of [12, 15, 18]) {
      await page.evaluate((value) => { window.__shipSizeMap.setZoom(value, { animate: false }); }, zoom);
      await page.waitForFunction((value) => window.__shipSizeMap.getZoom() === value, zoom);
      const state = await assertTrueSize();
      assert.ok(state.centered <= 1.5, "True-size rendering moved the geographic fix.");
      scales.push(state);
    }
    assert.ok(scales[2].lengthPx > scales[0].lengthPx * 60);
    await page.evaluate(() => { window.__shipSizeMap.setBearing(63); window.__shipSizeGps(29.82, 48.46, 90); });
    await page.waitForFunction(() => window.__shipSizeState()?.bearing === 63);
    const rotated = await assertTrueSize();
    assert.ok(rotated.centered <= 1.5);
    const symbols = [];
    const drawings = new Set();
    for (const id of ["ship", "outline", "double-circle", "cross", "triangle"]) {
      await chooseSymbol(id);
      const state = await assertTrueSize();
      assert.deepEqual(state.position, rotated.position, "Changing symbols moved the geographic position.");
      assert.ok(state.centered <= 1.5, "Changing symbols broke GTS centering.");
      assert.equal(state.headingLinePresent, false);
      assert.equal(state.saved.shipManualScale, false);
      assert.equal(state.saved.shipSize, rotated.saved.shipSize);
      const geometric = ["double-circle", "cross", "triangle"].includes(id);
      assert.equal(state.svgCount, geometric ? 2 : 1);
      if (geometric) assert.ok(Math.abs(state.markerWidthPx - state.markerLengthPx) < 0.01, "A geometric symbol was stretched to the hull aspect ratio.");
      drawings.add(await page.locator(".ship-pin .ship-rot").innerHTML());
      symbols.push({ id, lengthM: state.lengthM, widthM: state.widthM, markerWidthPx: state.markerWidthPx });
      await page.screenshot({ path: resolve(output, `${name}-${id}.png`) });
    }
    assert.equal(drawings.size, 5, "The five choices must render different symbols.");

    await chooseSymbol("circles-only");
    const circles = await assertPureCircles();
    assert.ok(circles.centered <= 1.5);
    assert.deepEqual(circles.position, rotated.position);
    assert.equal(circles.mode, "symbol");
    await page.screenshot({ path: resolve(output, `${name}-circles-only.png`) });

    await chooseSymbol("double-circle");
    await manual.check();
    await multiplier.evaluate((input) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "3");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.waitForFunction(() => window.__shipSizeState()?.saved.shipSize === 3);
    const manualAt18 = await page.evaluate(() => window.__shipSizeState());
    assert.ok(Math.abs(manualAt18.lengthPx - 144) < 0.05);
    assert.ok(Math.abs(manualAt18.markerWidthPx - manualAt18.markerLengthPx) < 0.01);
    await page.evaluate(() => { window.__shipSizeMap.setZoom(15, { animate: false }); });
    const manualAt15 = await page.evaluate(() => window.__shipSizeState());
    assert.equal(manualAt15.lengthPx, manualAt18.lengthPx);
    assert.equal(manualAt15.widthPx, manualAt18.widthPx);
    await manual.uncheck();
    const restored = await assertTrueSize();
    assert.equal(restored.saved.shipSize, 3);
    assert.equal(restored.saved.shipLengthM, 120);
    assert.equal(restored.saved.shipWidthM, 24);
    await page.evaluate(() => window.__shipSizeGps(30.15, 48.46, 350));
    await page.waitForFunction(() => Math.abs(window.__shipSizeState()?.position[0] - 30.15) < 1e-8);
    const moved = await assertTrueSize();
    assert.ok(moved.centered <= 1.5);
    assert.notEqual(moved.metresPerPixel, restored.metresPerPixel);

    await page.getByRole("button", { name: "Model", exact: true }).click();
    assert.equal(await page.getByLabel("التحجيم اليدوي في النموذج", { exact: true }).isChecked(), false);
    assert.equal(await page.getByRole("slider", { name: "حجم السفينة", exact: true }).isDisabled(), true);
    await page.getByLabel("التحجيم اليدوي في النموذج", { exact: true }).check();
    assert.equal(await manual.isChecked(), true);
    assert.equal(await page.getByRole("slider", { name: "حجم السفينة", exact: true }).inputValue(), "3");
    await page.getByLabel("التحجيم اليدوي في النموذج", { exact: true }).uncheck();
    await page.getByRole("button", { name: "Chart", exact: true }).click();
    await chooseSymbol("circles-only");
    await assertPureCircles();
    await page.locator("#tool-menu").evaluate((element) => { element.scrollTop = 0; });
    await page.screenshot({ path: resolve(output, `${name}.png`) });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);

    await page.reload({ waitUntil: "domcontentloaded" });
    await enter();
    await setting.click();
    assert.equal(await page.getByLabel("طول السفينة بالمتر", { exact: true }).inputValue(), "120");
    assert.equal(await page.getByLabel("عرض السفينة بالمتر", { exact: true }).inputValue(), "24");
    assert.equal(await manual.isChecked(), false);
    assert.equal(await symbol.inputValue(), "circles-only");
    await assertPureCircles();
    await manual.check();
    assert.equal(await multiplier.inputValue(), "3");
    await manual.uncheck();
    await assertPureCircles();
    await chooseSymbol("triangle");
    await assertTrueSize();
    await page.getByRole("button", { name: "استعادة الإعدادات الافتراضية", exact: true }).click();
    await page.waitForFunction(() => window.__shipSizeState()?.mode === "symbol");
    assert.equal(await page.getByLabel("طول السفينة بالمتر", { exact: true }).inputValue(), "");
    assert.equal(await page.getByLabel("عرض السفينة بالمتر", { exact: true }).inputValue(), "");
    assert.equal(await symbol.inputValue(), "ship");
    assert.deepEqual(errors, []);
    results.push({ name, scales, rotated, symbols, circles, restored, moved, errors, status: "passed" });
    console.log(`${name}: concentric circles only, no heading line, six symbols, dimensions, GTS, manual override and persistence passed`);
    await context.close();
  }
} catch (error) {
  const page = browser.contexts().at(-1)?.pages().at(-1);
  if (page) {
    writeFileSync(resolve(output, "failure-state.json"), JSON.stringify(await page.evaluate(() => window.__shipSizeState?.()), null, 2));
    await page.screenshot({ path: resolve(output, "failure.png") });
  }
  throw error;
} finally {
  writeFileSync(resolve(output, "results.json"), JSON.stringify({ url, results }, null, 2));
  await browser.close();
}

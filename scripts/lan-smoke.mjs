import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { chromium } from "playwright";

const url = process.env.LAN_SMOKE_URL || "http://127.0.0.1:8080/?survey=abdullah";
const output = resolve("test-results/lan-ui"); mkdirSync(output, { recursive: true });
const reviews = resolve(".impeccable/review/lan"); mkdirSync(reviews, { recursive: true });
const tcp = createServer(); tcp.listen(0, "127.0.0.1"); await once(tcp, "listening");
const bridgePort = tcp.address().port; await new Promise((done) => tcp.close(done));
const bridgeUrl = `http://127.0.0.1:${bridgePort}`;
const bridge = spawn(resolve("test-results/lan-windows/package/MarineLanBridge35.exe"), ["--port", String(bridgePort)], { windowsHide: true });
let bridgeLog = ""; bridge.stdout.on("data", (data) => { bridgeLog += data; }); bridge.stderr.on("data", (data) => { bridgeLog += data; });
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : process.platform === "win32" ? { channel: "msedge" } : {}) });
const results = [];
function nmea(body) { let sum = 0; for (const char of body) sum ^= char.charCodeAt(0); return `$${body}*${sum.toString(16).padStart(2, "0")}\r\n`; }
try {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }, { width: 1536, height: 912 }]) {
    const name = viewport.width === 390 ? "mobile" : viewport.width === 1536 ? "user-1536" : "desktop";
    const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
    await context.addInitScript(() => {
      localStorage.setItem("own-ship-name", "LAN TEST · بيانات اختبار"); localStorage.setItem("own-ship-terms", "1");
      let leaflet;
      Object.defineProperty(window, "L", { configurable: true, get: () => leaflet, set: (value) => {
        leaflet = value; value.Map.addInitHook(function () { window.__lanMap = this; });
      } });
      window.__lanState = () => {
        let ship, vector; const map = window.__lanMap;
        map?.eachLayer((layer) => {
          if (layer.getElement?.()?.classList.contains("ship-pin")) ship = layer;
          if (layer.options.className === "speed-vector-line") vector = layer;
        });
        const point = ship?.getLatLng(); const line = vector?.getLatLngs();
        return { lat: point?.lat, lng: point?.lng, vectorNm: line ? map.distance(line[0], line.at(-1)) / 1852 : null };
      };
    });
    const page = await context.newPage(); page.setDefaultTimeout(25000); const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const sender = createSocket("udp4"); sender.bind(0, "127.0.0.1"); await once(sender, "listening");
    const probe = createSocket("udp4"); probe.bind(0, "127.0.0.1"); await once(probe, "listening");
    const port = probe.address().port; await new Promise((done) => probe.close(done));
    const send = (message) => new Promise((done, fail) => sender.send(Buffer.from(message), port, "127.0.0.1", (error) => error ? fail(error) : done()));
    try {
      const enter = async () => {
        await page.getByRole("button", { name: "ابدأ الملاحة", exact: true }).click({ timeout: 60000 });
        await page.locator(".startup-splash").waitFor({ state: "detached" });
        await page.waitForFunction(() => window.__lanState()?.lat != null);
        await page.getByRole("tab", { name: "Sensors & connections", exact: true }).click();
        await page.getByRole("button", { name: "LAN", exact: true }).click();
      };
      assert.equal((await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 }))?.status(), 200);
      await enter();
      const panel = page.getByRole("region", { name: "LAN sensor", exact: true });
      await panel.waitFor();
      await page.getByLabel("LAN device IP", { exact: true }).fill("127.0.0.1");
      await page.getByRole("button", { name: "Switch to light mode", exact: true }).click();
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
      const contrast = await page.locator(".lan-primary-action").evaluateAll((buttons) => buttons.map((button) => {
        const style = getComputedStyle(button);
        const luminance = (rgb) => rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => { const n = v / 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
        const a = luminance(style.color), b = luminance(style.backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      }));
      assert.equal(contrast.length, 2); assert.ok(contrast.every((ratio) => ratio >= 4.5));
      await page.screenshot({ path: resolve(reviews, `${name}-light-connect.png`), fullPage: true, animations: "disabled" });
      await page.getByRole("button", { name: "Switch to dark mode", exact: true }).click();
      assert.equal(await page.getByLabel("LAN port", { exact: true }).inputValue(), "10110");
      assert.equal(await page.getByLabel("LAN reception mode", { exact: true }).inputValue(), "unicast");
      await page.getByLabel("LAN device IP", { exact: true }).fill("0.0.0.0");
      await page.getByRole("button", { name: "Connect LAN", exact: true }).click();
      await page.getByText(/0.0.0.0 الظاهر في الصورة/).waitFor();
      await page.screenshot({ path: resolve(reviews, `${name}-invalid-ip.png`), fullPage: true, animations: "disabled" });
      assert.equal(await page.getByRole("button", { name: "Disconnect LAN", exact: true }).count(), 0);
      await page.getByLabel("LAN device IP", { exact: true }).fill("");
      await page.getByLabel("LAN reception mode", { exact: true }).selectOption("multicast");
      assert.equal(await page.getByLabel("LAN multicast group", { exact: true }).inputValue(), "");
      await page.getByRole("button", { name: "اكتشاف مصدر LAN", exact: true }).click();
      await page.getByText(/عنوان Multicast يجب/).waitFor();
      await page.getByRole("button", { name: "إعداد JRC / Unicast", exact: true }).click();
      await page.getByText("إعدادات الخدمة المحلية", { exact: true }).click();
      await page.getByLabel("LAN bridge URL", { exact: true }).fill(bridgeUrl);
      await page.getByRole("button", { name: "تحديث بطاقات الشبكة", exact: true }).click();
      await page.getByText(/الخدمة المحلية جاهزة/).waitFor();
      await page.getByLabel("LAN local interface", { exact: true }).selectOption("127.0.0.1");
      await page.getByLabel("LAN port", { exact: true }).fill(String(port));
      const before = await page.evaluate(() => window.__lanState());
      await page.getByRole("button", { name: "اكتشاف مصدر LAN", exact: true }).click();
      await page.getByText("اكتشاف المصادر فقط", { exact: true }).waitFor();
      const rmc = nmea("GPRMC,120000,A,2949.1400,N,04827.9000,E,12,90,111126,,,A");
      await send(rmc);
      const source = page.getByRole("button", { name: /127\.0\.0\.1 · 1 packets/ }); await source.waitFor();
      assert.equal((await page.evaluate(() => window.__lanState())).lat, before.lat, "Passive LAN discovery moved the ship");
      await source.click(); await page.getByText("المنفذ مفتوح — بانتظار الموقع", { exact: true }).waitFor();
      await send(`UdPbC\0${rmc}${nmea("GPVTG,90,T,,M,12,N,22.224,K,A")}${nmea("GPZDA,120000,11,11,2026,00,00")}`);
      await page.getByText("موقع حي عبر LAN", { exact: true }).waitFor();
      await page.waitForFunction(() => Math.abs(window.__lanState()?.lat - 29.819) < 1e-9 && Math.abs(window.__lanState()?.vectorNm - 2) < 1e-8);
      assert.equal(await page.getByRole("button", { name: "Own ship GPS", exact: true }).isDisabled(), true);
      assert.equal(await page.getByRole("button", { name: "Network UDP", exact: true }).isDisabled(), true);
      await page.getByRole("button", { name: "GTS", exact: true }).click();
      await send(nmea("GPRMC,120001,A,2949.1460,N,04827.9060,E,12,90,111126,,,A"));
      await page.waitForFunction(() => Math.abs(window.__lanState()?.lat - 29.8191) < 1e-9);
      await page.getByText("إعدادات الخدمة المحلية", { exact: true }).click();
      await page.locator(".ecdis-ribbon__commands").evaluate((element) => { element.scrollTop = 0; });
      // Screenshots use a labelled test vessel and real loopback datagrams, never hardware data.
      await page.screenshot({ path: resolve(output, `${name}.png`), fullPage: true, animations: "disabled" });
      await page.screenshot({ path: resolve(reviews, `${name}.png`), fullPage: true, animations: "disabled" });
      await page.getByText("إعداد جهاز JRC وWindows 7 خطوة بخطوة", { exact: true }).click();
      await page.getByText("إعداد جهاز JRC وWindows 7 خطوة بخطوة", { exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: resolve(reviews, `${name}-setup.png`), fullPage: true, animations: "disabled" });
      await page.getByText("إعداد جهاز JRC وWindows 7 خطوة بخطوة", { exact: true }).click();
      const downloadEvent = page.waitForEvent("download");
      await page.getByRole("button", { name: "تنزيل تقرير الربط", exact: true }).click();
      const download = await downloadEvent; const reportPath = resolve(output, `${name}-diagnostics.json`); await download.saveAs(reportPath);
      const report = JSON.parse(readFileSync(reportPath, "utf8")); assert.equal(report.connection, "JRC LAN"); assert.equal(report.config.sourceIp, "127.0.0.1"); assert.ok(report.status.stats.fixes > 0); assert.match(report.status.runtime, /\.NET/);
      const zip = await fetch(new URL("/downloads/MARINE360-LAN-Windows7.zip", url)); assert.equal(zip.status, 200);
      const received = Buffer.from(await zip.arrayBuffer());
      assert.equal(createHash("sha256").update(received).digest("hex"), createHash("sha256").update(readFileSync(resolve("public/downloads/MARINE360-LAN-Windows7.zip"))).digest("hex"));
      await page.getByRole("button", { name: "Disconnect LAN", exact: true }).click();
      await page.waitForFunction(() => window.__lanState()?.vectorNm == null);
      assert.equal(await page.getByRole("button", { name: "Own ship GPS", exact: true }).isDisabled(), false);
      await page.getByRole("button", { name: "Network UDP", exact: true }).click();
      assert.equal(await page.getByLabel("UDP port", { exact: true }).inputValue(), "60004");
      assert.equal(await page.getByLabel("UDP multicast group", { exact: true }).inputValue(), "239.192.0.4");
      await page.getByLabel("UDP port", { exact: true }).fill("39001");
      await page.getByRole("button", { name: "LAN", exact: true }).click();
      assert.equal(await page.getByLabel("LAN port", { exact: true }).inputValue(), String(port));
      assert.equal(await page.getByLabel("LAN device IP", { exact: true }).inputValue(), "127.0.0.1");
      await page.reload({ waitUntil: "domcontentloaded" }); await enter();
      assert.equal(await page.getByLabel("LAN port", { exact: true }).inputValue(), String(port));
      assert.equal(await page.getByRole("button", { name: "Connect LAN", exact: true }).count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      assert.deepEqual(errors, []);
      results.push({ name, viewport, status: "passed", checks: ["JRC-specific defaults and validation", "CLR 2 companion health and Ethernet interface selection", "Passive discovery does not move ship", "Selected-source NMEA updates position and 10-minute vector", "GTS works with real UDP movement", "Competing sources blocked until disconnect", "Local diagnostic report and verified ZIP download", "Independent R5/LAN persistence and no auto-connect", "No page errors or horizontal overflow"] });
      console.log(`${name}: ${results.at(-1).checks.length} LAN checks passed`);
    } finally {
      const id = await page.evaluate(() => sessionStorage.getItem("marine360-udp-client-v1")).catch(() => null);
      if (id) await fetch(bridgeUrl + "/stop", { method: "POST", headers: { "Content-Type": "application/json", "X-Marine-Bridge": "1" }, body: JSON.stringify({ clientId: id }) }).catch(() => {});
      sender.close(); await context.close();
    }
  }
} catch (error) {
  writeFileSync(resolve(output, "failure.txt"), `${error.stack}\nBridge: ${bridgeLog}`); throw error;
} finally {
  writeFileSync(resolve(output, "results.json"), JSON.stringify({ browser: await browser.version(), results }, null, 2));
  await browser.close(); bridge.kill();
}

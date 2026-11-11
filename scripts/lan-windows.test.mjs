import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { request as httpRequest } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { buildWindowsLan } from "./build-lan-windows.mjs";
import { parseNmeaLine } from "../src/lib/nmea.ts";

const clientId = "lan-test-client-0123456789";
const otherClient = "other-test-client-987654321";
const origin = "https://marine360.onrender.com";
export function sentence(body) {
  let sum = 0; for (const ch of body) sum ^= ch.charCodeAt(0);
  return `$${body}*${sum.toString(16).padStart(2, "0")}\r\n`;
}
async function tcpPort() {
  const server = createServer(); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const port = server.address().port; await new Promise((resolve) => server.close(resolve)); return port;
}
async function udpPort() {
  const socket = createSocket("udp4"); socket.bind(0, "127.0.0.1"); await once(socket, "listening");
  const port = socket.address().port; await new Promise((resolve) => socket.close(resolve)); return port;
}
async function until(read, check, timeout = 8000) {
  const started = Date.now(); let result;
  do { result = await read(); if (check(result)) return result; await delay(80); } while (Date.now() - started < timeout);
  assert.fail(`Timed out: ${JSON.stringify(result)}`);
}

test("Windows LAN companion implements the browser bridge on CLR 2 and CLR 4", { skip: process.platform !== "win32", timeout: 60000 }, async (t) => {
  const binaries = buildWindowsLan();
  for (const binary of binaries) await t.test(binary.endsWith("35.exe") ? ".NET 3.5 / Windows 7 baseline" : ".NET 4", { timeout: 25000 }, async () => {
    const httpPort = await tcpPort(); const port = await udpPort();
    const proc = spawn(binary, ["--port", String(httpPort), "--allow-origin", origin], { windowsHide: true });
    let log = ""; proc.stdout.on("data", (chunk) => { log += chunk; }); proc.stderr.on("data", (chunk) => { log += chunk; });
    const url = `http://127.0.0.1:${httpPort}`;
    const sender = createSocket("udp4"); sender.bind(0, "127.0.0.1"); await once(sender, "listening");
    const controller = new AbortController(); let streaming;
    const batches = []; const statuses = [];
    const health = async () => (await fetch(`${url}/health?clientId=${clientId}`, { signal: AbortSignal.timeout(3000) })).json();
    const post = (path, data, headers = {}) => fetch(url + path, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "X-Marine-Bridge": "1", ...headers }, body: JSON.stringify(data), signal: AbortSignal.timeout(5000) });
    const config = { sourceIp: "", interfaceIp: "127.0.0.1", mode: "unicast", group: "", port, requireChecksum: true };
    const start = async (changes = {}, id = clientId) => { const result = await post("/start", { clientId: id, config: { ...config, ...changes } }); return { status: result.status, body: await result.json() }; };
    const send = (value, address = "127.0.0.1") => new Promise((resolve, reject) => sender.send(Buffer.from(value), port, address, (error) => error ? reject(error) : resolve()));
    try {
      await until(async () => { try { return await health(); } catch { return null; } }, (value) => value?.bridge === "marine360-udp-v1");
      assert.match(log, /bridge ready/);
      assert.equal((await health()).active, false);
      assert.equal((await fetch(url + "/health", { headers: { Origin: "https://unapproved.invalid" } })).status, 403);
      const badHost = await new Promise((resolve, reject) => {
        const req = httpRequest(url + "/health", { headers: { Host: "attacker.invalid" } }, (response) => { response.resume(); resolve(response.statusCode); });
        req.on("error", reject); req.end();
      });
      assert.equal(badHost, 403);
      const preflight = await fetch(url + "/start", { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Private-Network": "true" } });
      assert.equal(preflight.status, 204); assert.equal(preflight.headers.get("access-control-allow-origin"), origin); assert.equal(preflight.headers.get("access-control-allow-private-network"), "true");
      assert.equal((await post("/start", { clientId, config }, { "X-Marine-Bridge": "" })).status, 403);
      assert.equal((await start({ sourceIp: "0.0.0.0" })).status, 400);
      assert.equal((await start({ mode: "multicast", group: "" })).status, 400);
      assert.equal((await start({ port: 65536 })).status, 400);
      const discovery = await start(); assert.equal(discovery.status, 200); assert.equal(discovery.body.owned, true);
      const session = discovery.body.sessionId;
      assert.equal((await start({}, otherClient)).status, 400);
      assert.equal((await post("/stop", { clientId: otherClient, sessionId: session })).status, 400);
      assert.equal((await health()).sessionId, session);
      const response = await fetch(`${url}/stream?clientId=${clientId}`, { signal: controller.signal, headers: { Origin: origin } });
      assert.equal(response.status, 200); assert.match(response.headers.get("content-type"), /text\/event-stream/);
      streaming = (async () => {
        let buffer = ""; const reader = response.body.getReader(); const decoder = new TextDecoder();
        try {
          for (;;) {
            const value = await reader.read(); if (value.done) return;
            buffer += decoder.decode(value.value, { stream: true }); let boundary;
            while ((boundary = buffer.indexOf("\n\n")) >= 0) {
              const event = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
              const data = event.split("\n").find((line) => line.startsWith("data: "));
              if (!data) continue;
              (event.includes("event: nmea") ? batches : statuses).push(JSON.parse(data.slice(6)));
            }
          }
        } catch (error) { if (!controller.signal.aborted) throw error; }
      })();
      const rmc = sentence("GPRMC,120000,A,2949.1400,N,04827.9000,E,12,90,111126,,,A");
      await send(rmc);
      const detected = await until(health, (value) => value.stats.fixes === 1);
      assert.equal(detected.stats.senders[0].ip, "127.0.0.1");
      assert.equal(detected.config.sourceIp, "");
      const selected = await start({ sourceIp: "127.0.0.1" }); assert.notEqual(selected.body.sessionId, session);
      await send(`UdPbC\0\\s:GP0001*1A\\${rmc}${sentence("GPVTG,90,T,,M,12,N,22.224,K,A")}${sentence("GPZDA,120000,11,11,2026,00,00")}`);
      await until(() => Promise.resolve(batches), (values) => values.some((batch) => batch.sessionId === selected.body.sessionId));
      const batch = batches.find((item) => item.sessionId === selected.body.sessionId);
      const fix = parseNmeaLine(batch.lines[0]); assert.ok(Math.abs(fix.lat - 29.819) < 1e-9); assert.equal(fix.sogKn, 12); assert.equal(fix.cogDeg, 90);
      assert.equal(batch.sourceIp, "127.0.0.1"); assert.ok(Date.now() - batch.receivedAt < 5000);
      await send("$GPRMC,broken*00\r\n"); await send("RaUdP\0binary");
      const invalid = await until(health, (value) => value.stats.invalidChecksums > 0 && value.stats.unsupported > 0);
      assert.equal(invalid.stats.fixes, 1); assert.ok(invalid.stats.lastPacketPreview.length > 0);
      const check = spawn(binary, ["--check", "--port", String(httpPort)], { windowsHide: true }); let checkLog = "";
      check.stdout.on("data", (value) => { checkLog += value; }); assert.equal((await once(check, "exit"))[0], 0); assert.match(checkLog, /service is ready/);
      await start({ sourceIp: "127.0.0.2" }); await send(rmc);
      const filtered = await until(health, (value) => value.stats.filtered > 0); assert.equal(filtered.stats.fixes, 0); assert.equal(filtered.stats.sentences, 0);
      await start({ sourceIp: "127.0.0.1" }); await send(rmc.slice(0, 23)); await send(rmc.slice(23));
      await until(health, (value) => value.stats.fixes === 1);
      const multicast = await start({ sourceIp: "127.0.0.1", mode: "multicast", group: "239.192.22.15" }); assert.equal(multicast.status, 200);
      sender.setMulticastInterface("127.0.0.1"); sender.setMulticastLoopback(true);
      await send(rmc, "239.192.22.15"); await until(health, (value) => value.stats.fixes === 1);
      assert.equal((await post("/stop", { clientId, sessionId: session })).status, 200); assert.equal((await health()).active, true, "Stale-session stop closed the new receiver");
      assert.equal((await post("/stop", { clientId, sessionId: multicast.body.sessionId })).status, 200); assert.equal((await health()).active, false);
      assert.equal((await fetch(`${url}/stream?clientId=${otherClient}`)).status, 409);
      await until(() => Promise.resolve(statuses), (values) => values.some((value) => !value.active));
      if (binary.endsWith("35.exe")) {
        controller.abort(); await streaming; streaming = null;
        assert.equal((await start({ sourceIp: "127.0.0.1" })).status, 200);
        await until(health, (value) => !value.active, 18000);
      }
    } finally {
      controller.abort(); await streaming?.catch(() => {}); sender.close(); proc.kill(); await once(proc, "exit").catch(() => {});
    }
  });
});

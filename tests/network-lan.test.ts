import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_LAN_CONFIG, DEFAULT_UDP_CONFIG, parseUdpPreferences, validateUdpConfig } from "../src/lib/network-udp-types.ts";
import { lanSubnetHint } from "../src/lib/network-lan.ts";

test("JRC LAN uses an application-selected unicast port with no invented device IP or multicast group", () => {
  assert.equal(DEFAULT_LAN_CONFIG.sourceIp, "");
  assert.equal(DEFAULT_LAN_CONFIG.port, 10110);
  assert.equal(DEFAULT_LAN_CONFIG.mode, "unicast");
  assert.equal(DEFAULT_LAN_CONFIG.group, "");
  assert.equal(validateUdpConfig(DEFAULT_LAN_CONFIG), null);
  assert.ok(validateUdpConfig({ ...DEFAULT_LAN_CONFIG, sourceIp: "0.0.0.0" }));
  assert.ok(validateUdpConfig({ ...DEFAULT_LAN_CONFIG, mode: "multicast" }));
  assert.equal(validateUdpConfig({ ...DEFAULT_LAN_CONFIG, mode: "multicast", group: "239.1.2.3" }), null);
});

test("invalid LAN preferences recover to LAN defaults, preserving independent R5 preferences", () => {
  for (const saved of [null, "bad", '{"config":{"port":0}}']) {
    assert.deepEqual(parseUdpPreferences(saved, DEFAULT_LAN_CONFIG).config, DEFAULT_LAN_CONFIG);
    assert.deepEqual(parseUdpPreferences(saved).config, DEFAULT_UDP_CONFIG);
  }
  const raw = JSON.stringify({ config: { sourceIp: "192.168.60.163", port: 20001 } });
  assert.equal(parseUdpPreferences(raw, DEFAULT_LAN_CONFIG).config.port, 20001);
  assert.equal(parseUdpPreferences(raw, DEFAULT_LAN_CONFIG).config.group, "");
  assert.equal(parseUdpPreferences(raw).config.port, 20001);
  assert.equal(parseUdpPreferences(raw).config.group, "239.192.0.4");
});

test("subnet hints use the selected adapter mask and never claim physical reachability", () => {
  const nic = { name: "Ethernet", address: "192.168.60.10", netmask: "255.255.255.0", internal: false };
  assert.equal(lanSubnetHint("192.168.60.163", nic), "same");
  assert.equal(lanSubnetHint("192.168.61.163", nic), "different");
  assert.equal(lanSubnetHint(nic.address, nic), "same-address");
  assert.equal(lanSubnetHint("192.168.60.163", { ...nic, netmask: "255.255.252.0" }), "same");
  assert.equal(lanSubnetHint("192.168.63.163", { ...nic, netmask: "255.255.252.0" }), "same");
  assert.equal(lanSubnetHint("192.168.64.163", { ...nic, netmask: "255.255.252.0" }), "different");
  assert.equal(lanSubnetHint("192.168.60.163", { ...nic, netmask: "255.0.255.0" }), "unknown");
  assert.equal(lanSubnetHint("0.0.0.0", nic), "unknown");
  assert.equal(lanSubnetHint("192.168.60.163"), "unknown");
  assert.equal(lanSubnetHint("192.168.60.163", { ...nic, address: "127.0.0.1", internal: true }), "loopback");
});

import { isIpv4, type UdpInterface } from "./network-udp-types.ts";

function ipv4Number(value: string): number {
  return value.split(".").reduce((result, octet) => (result * 256 + Number(octet)) >>> 0, 0);
}

/** This is a local subnet hint, not a test of cable, routing, or device reachability. */
export function lanSubnetHint(sourceIp: string, network?: UdpInterface): "unknown" | "same" | "different" | "same-address" | "loopback" {
  if (!network || !isIpv4(sourceIp) || sourceIp === "0.0.0.0" || !isIpv4(network.address) || !isIpv4(network.netmask)) return "unknown";
  if (network.internal || network.address.startsWith("127.")) return "loopback";
  if (sourceIp === network.address) return "same-address";
  const mask = ipv4Number(network.netmask);
  const inverse = (~mask) >>> 0;
  if (!mask || (inverse & (inverse + 1)) !== 0) return "unknown";
  return (ipv4Number(sourceIp) & mask) === (ipv4Number(network.address) & mask) ? "same" : "different";
}

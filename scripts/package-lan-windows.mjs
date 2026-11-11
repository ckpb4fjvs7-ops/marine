import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { buildWindowsLan } from "./build-lan-windows.mjs";

const stage = resolve("test-results/lan-windows/package");
const zip = resolve("public/downloads/MARINE360-LAN-Windows7.zip");
mkdirSync(stage, { recursive: true }); mkdirSync(resolve("public/downloads"), { recursive: true });
buildWindowsLan(stage);
for (const name of ["START-LAN.cmd", "CHECK-LAN.cmd", "ALLOW-LAN-FIREWALL.cmd", "allow-lan-firewall.ps1", "MarineLanBridge.cs"]) {
  const source = resolve("scripts/lan-windows", name); const target = resolve(stage, name);
  if (name.endsWith(".cmd")) writeFileSync(target, readFileSync(source, "utf8").replace(/\r?\n/g, "\r\n"));
  else copyFileSync(source, target);
}
// Windows 7 Notepad detects the Arabic README reliably with a UTF-8 BOM.
writeFileSync(resolve(stage, "README-AR.txt"), "\ufeff" + readFileSync(resolve("docs/JRC_LAN_AR.md"), "utf8").replace(/\r?\n/g, "\r\n"));
const files = readdirSync(stage).filter((name) => name !== "manifest.json").sort().map((name) => {
  const data = readFileSync(resolve(stage, name));
  return { name, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex") };
});
writeFileSync(resolve(stage, "manifest.json"), JSON.stringify({ application: "MARINE360 LAN", bridge: "marine360-udp-v1", target: "Windows 7 .NET 3.5 / .NET 4, AnyCPU", source: "scripts/lan-windows/MarineLanBridge.cs", files }, null, 2));
if (existsSync(zip)) unlinkSync(zip);
const result = spawnSync("powershell.exe", ["-NoLogo", "-NoProfile", "-Command", "Add-Type -AssemblyName System.IO.Compression.FileSystem\n[IO.Compression.ZipFile]::CreateFromDirectory($env:MARINE_LAN_PACKAGE_STAGE, $env:MARINE_LAN_PACKAGE_ZIP, [IO.Compression.CompressionLevel]::Optimal, $false)"], {
  env: { ...process.env, MARINE_LAN_PACKAGE_STAGE: stage, MARINE_LAN_PACKAGE_ZIP: zip }, windowsHide: true, encoding: "utf8",
});
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(result.stdout + result.stderr);
const data = readFileSync(zip);
console.log(JSON.stringify({ file: basename(zip), path: zip, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex") }, null, 2));

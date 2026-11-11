import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Both targets use C# 3; the CLR 2 build runs on Windows 7's bundled .NET 3.5.1. */
export function buildWindowsLan(output = resolve("test-results/lan-windows/bin")) {
  if (process.platform !== "win32") throw new Error("Build the Windows LAN companion on Windows with .NET Framework compilers.");
  mkdirSync(output, { recursive: true });
  const source = resolve("scripts/lan-windows/MarineLanBridge.cs");
  const framework = join(process.env.WINDIR || "C:/Windows", "Microsoft.NET/Framework");
  const binaries = [];
  for (const [version, name] of [["v3.5", "MarineLanBridge35.exe"], ["v4.0.30319", "MarineLanBridge.exe"]]) {
    const compiler = join(framework, version, "csc.exe");
    if (!existsSync(compiler)) throw new Error(`Required .NET compiler not found: ${compiler}`);
    const path = join(output, name);
    const result = spawnSync(compiler, ["/nologo", `/langversion:${version === "v3.5" ? "default" : "3"}`, "/target:exe", "/platform:anycpu", "/optimize+", "/r:System.Web.Extensions.dll", `/out:${path}`, source], { encoding: "utf8", windowsHide: true });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(result.stdout + result.stderr);
    binaries.push(path);
  }
  return binaries;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const file of buildWindowsLan(process.argv[2] ? resolve(process.argv[2]) : undefined)) console.log(file);
}

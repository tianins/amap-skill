import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { COMMAND_ORDER } from "../scripts/lib/validators.ts";

const cli = fileURLToPath(new URL("../scripts/amap.ts", import.meta.url));
const cwd = mkdtempSync(join(tmpdir(), "amap-cli-"));
afterAll(() => rmSync(cwd, { recursive: true, force: true }));
const preload = join(cwd, "offline.ts");
await Bun.write(join(cwd, ".env"), "AMAP_MAPS_API_KEY=workspace-dummy");
await Bun.write(preload, `
globalThis.fetch = async (input, options) => {
  const url = new URL(input);
  const leaked = 'untrusted body ' + url.href;
  if (url.origin !== 'https://restapi.amap.com' || options.redirect !== 'error') throw Error(leaked);
  switch (url.searchParams.get('address')) {
    case 'http': return new Response(leaked, { status: 400 });
    case 'parse': return new Response(leaked);
    case 'network': throw Error(leaked);
    case 'api': return Response.json({ status: '0', info: leaked, infocode: leaked });
    default: return Response.json({ status: '1', geocodes: [], matched: url.searchParams.get('key') === process.env.EXPECTED });
  }
};`);

function runCli(args: string[], extra: Record<string, string> = {}, isolated = true) {
  const cmd = [process.execPath, ...(isolated ? ["--env-file=/dev/null"] : []), "--preload", preload, cli, ...args];
  const { stdout, stderr, exitCode } = Bun.spawnSync(cmd, { cwd, env: { HOME: join(cwd, "empty"), ...extra } });
  return { stdout: stdout.toString(), stderr: stderr.toString(), exitCode };
}

test("global help and every command help work without credentials", () => {
  const result = runCli(["--help"]);
  expect(result.exitCode).toBe(0);
  expect(result.stdout).toContain("AMap Script CLI");
  expect(result.stdout).toContain("reverse-geocode --location <lon,lat>");
  expect(COMMAND_ORDER).toHaveLength(16);
  for (const command of COMMAND_ORDER) expect(runCli([command, "--help"]).stdout).toContain("--format");
});

test("unknown command and invalid coordinates exit 2 without echoing user input", () => {
  for (const args of [["unknown-command"], ["reverse-geocode", "--location", "invalid-coordinate"], ["weather", "--invalid", "bad"]]) {
    const result = runCli(args);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toMatch(/Unknown command|Invalid flags/);
    expect(result.stderr).not.toContain(args.at(-1)!);
  }
});

test("missing credentials exit 2; never accept workspace .env, even with bare bun", () => {
  for (const isolated of [true, false]) {
    const result = runCli(["geocode", "--address", "甲"], {}, isolated);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("AMAP_MAPS_API_KEY");
  }
});

test("private HOME config is parsed without sourcing; environment takes precedence", async () => {
  await Bun.write(join(cwd, ".config/amap/.env"), 'OTHER=$(exit 1)\nAMAP_MAPS_API_KEY="home-dummy" # private\n');
  for (const extra of [{ EXPECTED: "home-dummy" }, { EXPECTED: "env-dummy", AMAP_MAPS_API_KEY: "env-dummy" }]) {
    const result = runCli(["geocode", "--address", "甲", "--format=raw"], { HOME: cwd, ...extra });
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout).matched).toBe(true);
  }
});

for (const scenario of ["http", "parse", "network", "api"]) {
  test(`${scenario} errors never echo URLs, keys or response contents even in raw mode`, () => {
    const result = runCli(["geocode", "--address", scenario, "--format", "raw"], { AMAP_MAPS_API_KEY: "dummy/secret?" });
    expect(result.exitCode).toBe(scenario === "api" ? 4 : 3);
    expect(result.stdout).toBe("");
    expect(result.stderr).not.toMatch(/dummy|secret|https:|untrusted body|key=/i);
  });
}

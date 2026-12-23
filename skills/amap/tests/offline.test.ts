import { expect, test } from "bun:test";
import { executeCommand } from "../scripts/lib/commands.ts";
import { getAmapApiKey } from "../scripts/lib/config.ts";
import { getJsonWithRetry } from "../scripts/lib/http.ts";
import { isCommandName, validateCommandFlags, type CommandName } from "../scripts/lib/validators.ts";

const examples: [CommandName, Record<string, string>, object, object][] = [
  ["ip-location", { ip: "192.0.2.1" }, { city: "甲" }, { city: "甲" }],
  ["weather", { city: "甲" }, { forecasts: [{ casts: [{ daytemp: "22", extra: "noise" }] }] }, { forecasts: [{ casts: [{ daytemp: "22" }] }] }],
  ["weather", { city: "甲", extensions: "base" }, { lives: [{ weather: "晴" }] }, { lives: [{ weather: "晴" }] }],
  ["geocode", { address: "甲路" }, { geocodes: [{ location: "110,32", other: "noise" }] }, { geocodes: [{ location: "110,32" }] }],
  ["reverse-geocode", { location: "110,31" }, { regeocode: { addressComponent: { city: "甲" } } }, { city: "甲" }],
  ["poi-text", { keywords: "甲" }, { pois: Array(7).fill({ name: "甲", photos: ["noise"] }) }, { pois: Array(5).fill({ name: "甲" }) }],
  ["poi-around", { location: "110,31" }, { pois: [{ distance: "220" }] }, { pois: [{ distance: "220" }] }],
  ["poi-detail", { id: "ABC" }, { pois: [{ biz_ext: { rating: "4" } }] }, { pois: [{ rating: "4" }] }],
  ["distance", { origins: "110,31|112,32", destination: "110,32" }, { results: [{ code: "1" }, { distance: "12" }] }, { results: [{ code: "1" }, { distance: "12" }] }],
];

for (const [command, raw, data, expected] of examples) {
  test(`${command} strips irrelevant fields by default`, async () => {
    expect(isCommandName(command)).toBe(true);
    const result = await executeCommand(command, validateCommandFlags(command, raw), {
      apiKey: "unused", requestJson: async () => ({ status: "1", noise: true, ...data }),
    });
    expect(result).toEqual(expected);
  });
}

test("configuration requires a key and does not fall back to a relative HOME", () => {
  expect(() => getAmapApiKey({ HOME: "." })).toThrow();
  expect(getAmapApiKey({ AMAP_MAPS_API_KEY: " fake " })).toBe("fake");
});

test("candidate errors never include a reflected key or credential URL", async () => {
  const result = executeCommand("walk-route-address", { "origin-address": "甲", "destination-address": "乙" }, {
    apiKey: "test-key", requestJson: async () => ({ status: "1", pois: [{ name: "https://example.invalid/?key=test-key", location: "110,31" }] }),
  });
  await expect(result).rejects.toThrow(/Confirm origin/);
  expect(await result.catch(error => error.message)).not.toMatch(/https:|test-key/);
});

test("timeout during body read is sanitized; retry recovers from 429; rejects other origins", async () => {
  const original = globalThis.fetch;
  const request = { url: "https://restapi.amap.com/v3/ip", params: { key: "test-key" }, retries: 0, timeoutMs: 10 };
  try {
    globalThis.fetch = (async (url, options) => ({
      ok: true,
      json: () => new Promise((_, reject) => options?.signal?.addEventListener("abort", () => reject(Error(String(url))))),
    })) as typeof fetch;
    await expect(getJsonWithRetry(request)).rejects.toThrow(/^Network request timed out\.$/);
    let count = 0;
    globalThis.fetch = (async () => ++count === 1 ? new Response(null, { status: 429 }) : Response.json({ ok: true })) as typeof fetch;
    expect(await getJsonWithRetry({ ...request, retries: 1 })).toEqual({ ok: true });
    await expect(getJsonWithRetry({ ...request, url: "http://example.invalid" })).rejects.toThrow("Invalid endpoint");
    expect(count).toBe(2);
  } finally {
    globalThis.fetch = original;
  }
});

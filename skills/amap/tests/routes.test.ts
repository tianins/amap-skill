import { expect, test } from "bun:test";
import { executeCommand } from "../scripts/lib/commands.ts";
import type { HttpGetRequest } from "../scripts/lib/http.ts";
import { validateCommandFlags, type CommandName } from "../scripts/lib/validators.ts";

const coords = { origin: "110,30", destination: "111,31" };
const cities = { city: "甲市", cityd: "乙市" };
const path = { distance: "5000", duration: "800", steps: [{ polyline: "noise" }] };
const drive = { status: "1", route: { taxi_cost: "21.5", paths: [path] } };
const line = (name: string) => ({ name, departure_stop: { name: "甲" }, arrival_stop: { name: "乙" }, polyline: "noise" });
const transit = { status: "1", route: { transits: [{
  distance: "4300", duration: "2400", walking_distance: "210", cost: "4",
  segments: [
    { walking: { steps: [{ polyline: "noise" }] }, bus: { buslines: [line("地铁1号线"), line("快车")] } },
    { bus: { buslines: [line("2路")] } }, { walking: [], bus: [] },
  ],
}] } };

function run(command: CommandName, flags: Record<string, string>, ...responses: unknown[]) {
  const calls: HttpGetRequest[] = [];
  const result = executeCommand(command, validateCommandFlags(command, flags), {
    apiKey: "test-key", requestJson: async request => { calls.push(request); return responses.shift(); },
  });
  return { result, calls };
}

test("transit keeps transfers, stops, fare and alternatives; forwards only transit parameters", async () => {
  const options = { strategy: "2", date: "2032-02-29", time: "07:30" };
  const { calls, result } = run("transit-route-coords", { ...coords, ...cities, ...options }, transit);
  const summary = await result;
  expect(calls[0]?.params).toMatchObject({ ...coords, ...cities, ...options });
  expect(summary).toMatchObject({ transits: [{ distance: "4300", duration: "2400", walking_distance: "210", cost: "4", transfers: 1 }] });
  const text = JSON.stringify(summary);
  for (const word of ["地铁1号线", "快车", "2路", "甲", "乙"]) expect(text).toContain(word);
  expect(text).not.toMatch(/polyline|noise|steps/);
});

test("each transit alternative and transfer keeps its own direction and next stop, raw stays intact", async () => {
  const metro = "地铁1号线(市区线)(西城--东城(北广场))";
  const reverse = "地铁1号线（市区线）（东城（北广场）--西城）";
  const segment = (...buslines: object[]) => ({ bus: { buslines } });
  const outbound = segment(
    { ...line(metro), via_num: "2", duration: "320", via_stops: [{ name: "中街" }, { name: "南街" }] },
    { ...line("快线(西城--北城)"), via_num: "0", via_stops: [] },
  );
  const transfer = segment({ ...line("2路(南城--西站（东门）)"), departure_stop: { name: "乙" }, arrival_stop: { name: "丙" }, via_num: 0 });
  const inbound = segment({ ...line(reverse), departure_stop: { name: "乙" }, arrival_stop: { name: "甲" }, via_stops: [{ name: "南街" }] });
  const payload = { status: "1", route: { transits: [{ segments: [outbound, transfer] }, { segments: [inbound] }] } };
  const flags = { ...coords, ...cities };
  const original = structuredClone(payload);
  const result = await run("transit-route-coords", flags, payload).result;
  expect(result).toMatchObject({ transits: [
    { transfers: 1, rides: [
      { buslines: [
        { name: metro, direction: "东城(北广场)", next_stop: "中街", duration: "320", via_num: "2" },
        { direction: "北城", next_stop: "乙" },
      ] },
      { buslines: [{ direction: "西站（东门）", next_stop: "丙" }] },
    ] },
    { transfers: 0, rides: [{ buslines: [{ name: reverse, direction: "西城", next_stop: "南街" }] }] },
  ] });
  expect(JSON.stringify(result)).not.toMatch(/via_stops|polyline|noise/);
  expect(await run("transit-route-coords", { ...flags, format: "raw" }, payload).result).toEqual(original);
});

test("no guessed terminus on loops or next stop from missing, malformed or incomplete data", async () => {
  const buslines = [
    { ...line("环线(起点--起点)"), via_stops: [{ name: "东门" }] },
    line("5路(总站--总站)"), line("3号线外环(甲--乙)"), line("快车(甲--乙--丙)"),
    line("6路(甲--乙)(丙--丁)"), line("7路(支线(甲--乙))"), line("8路循环(甲--乙)"),
    { ...line("7路(甲--乙"), via_num: "1", via_stops: [] },
    { ...line("地铁1号线"), via_stops: [null, { name: "不能跳站" }] },
    { name: [], arrival_stop: { name: [] }, via_num: 0 }, { ...line("9路"), via_num: "", via_stops: [] },
  ];
  const payload = { status: "1", route: { transits: [{ segments: [{ bus: { buslines } }] }] } };
  const result = await run("transit-route-coords", { ...coords, ...cities }, payload).result;
  expect(result).toMatchObject({ transits: [{ rides: [{ buslines: buslines.map((_, i) => ({
    direction: null, next_stop: i === 0 ? "东门" : null,
  })) }] }] });
});

test("drive requests all, preserves supplied taxi estimate only, raw keeps original payload", async () => {
  const { calls, result } = run("drive-route-coords", coords, drive);
  expect(await result).toEqual({ taxi_cost: "21.5", paths: [{ distance: "5000", duration: "800" }] });
  expect(calls[0]?.params.extensions).toBe("all");
  expect(await run("drive-route-coords", coords, { status: "1", route: { paths: [], taxi_cost: [] } }).result).toEqual({ paths: [] });
  const raw = run("drive-route-coords", { ...coords, format: "raw" }, drive);
  expect(await raw.result).toEqual(drive);
  expect(raw.calls[0]?.params).not.toHaveProperty("format");
});

test("multiple POI destinations reuse a unique exact origin even if it was not ranked first", async () => {
  const poi = (name: string, location: string) => ({ name, location, id: name });
  const { calls, result } = run("transit-route-address", {
    "origin-address": "甲馆", "destination-address": "乙馆|丙馆", "origin-city": "甲市", "destination-city": "乙市", time: "08:01", strategy: "5",
  }, { status: "1", pois: [poi("甲馆入口", "110,31"), poi("甲馆", coords.origin)] },
  { status: "1", pois: [poi("乙馆", coords.destination)] }, { status: "1", pois: [poi("丙馆", "111,32")] }, transit, transit);
  const summary = await result;
  expect(calls.map(c => c.params.keywords).filter(Boolean)).toEqual(["甲馆", "乙馆", "丙馆"]);
  expect(calls[0]?.params.citylimit).toBe("true");
  expect(calls.slice(3).map(c => c.params.destination)).toEqual([coords.destination, "111,32"]);
  for (const call of calls.slice(3)) {
    expect(call.params).toMatchObject({ origin: coords.origin, ...cities, time: "08:01", strategy: "5" });
    expect(call.params).not.toHaveProperty("waypoints");
  }
  expect(summary).toMatchObject([{ destination: "乙馆" }, { destination: "丙馆" }]);
});

test("never guesses a fuzzy or duplicate POI; candidate list is bounded", async () => {
  for (const name of ["甲馆", "甲馆新区"]) {
    const pois = Array.from({ length: 10 }, (_, i) => ({ name, address: `路${i}`, location: `110,${i}`, photos: ["noise"] }));
    const { calls, result } = run("walk-route-address", { "origin-address": "甲馆", "destination-address": "乙馆" }, { status: "1", pois });
    await expect(result).rejects.toMatchObject({ exitCode: 4 });
    const message = await result.catch(error => error.message);
    expect(message).toContain("路0");
    expect(message).toContain("110,0");
    expect(message).not.toMatch(/路5|noise/);
    expect(calls).toHaveLength(1);
  }
});

test("explicit geocoding and coordinate inputs work without POI guessing", async () => {
  const { calls, result } = run("bike-route-address", { "origin-address": "address:甲路", "destination-address": coords.destination },
    { status: "1", geocodes: [{ location: coords.origin }] }, { errcode: 0, data: { paths: [path] } });
  expect(await result).toEqual({ paths: [{ distance: "5000", duration: "800" }] });
  expect(calls[0]?.params.address).toBe("甲路");
  expect(calls[1]?.params).toMatchObject(coords);
});

test("multi-coordinate raw responses retain order and independent routes", async () => {
  const { result, calls } = run("drive-route-coords", { ...coords, destination: "111,31|112,32", format: "raw" }, drive, drive);
  expect(await result).toEqual([{ destination: "111,31", result: drive }, { destination: "112,32", result: drive }]);
  expect(calls.map(c => c.params.destination)).toEqual(["111,31", "112,32"]);
});

test("invalid route flags fail before a request", () => {
  for (const flags of [{ time: "24:01" }, { date: "2031-02-29" }, { strategy: "4" }, { format: "xml" }, { destination: "111,31|" }, { destination: Array(6).fill("111,31").join("|") }, { origin: ",1" }]) {
    expect(() => validateCommandFlags("transit-route-coords", { ...coords, ...cities, ...flags })).toThrow();
  }
  expect(() => validateCommandFlags("walk-route-coords", { ...coords, time: "08:30" })).toThrow();
  expect(() => validateCommandFlags("walk-route-address", { "origin-address": "甲", "destination-address": "乙||丙" })).toThrow();
});

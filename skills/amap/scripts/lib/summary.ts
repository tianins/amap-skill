import { isRecord } from "./config.ts";
import type { DirectCommand } from "./endpoints.ts";

type Row = Record<string, unknown>;

export function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function fields(value: unknown, keys: string): Row {
  const result: Row = {};
  if (!isRecord(value)) return result;
  for (const key of keys.split(" ")) {
    const v = value[key];
    if ((typeof v === "string" && v.trim()) || typeof v === "number") result[key] = v;
  }
  return result;
}

export function candidate(row: Row) {
  return fields(row, "id name formatted_address cityname adname address location distance level");
}

function ride(line: Row) {
  return {
    ...fields(line, "name trip type via_num"),
    departure_stop: fields(line.departure_stop, "name").name,
    arrival_stop: fields(line.arrival_stop, "name").name,
  };
}

function transitSummary(plan: Row) {
  const rides = [];
  for (const segment of rows(plan.segments)) {
    const lines = rows(isRecord(segment.bus) ? segment.bus.buslines : null);
    // Bus lines in one segment are alternatives, not additional transfers.
    if (lines.length) rides.push({ buslines: lines.map(ride) });
    if (isRecord(segment.railway) && (segment.railway.name || segment.railway.trip)) {
      rides.push({ railway: ride(segment.railway) });
    }
    if (isRecord(segment.taxi) && segment.taxi.distance) rides.push({ taxi: fields(segment.taxi, "distance duration cost") });
  }
  return {
    ...fields(plan, "distance duration walking_distance cost"),
    transfers: rides.length ? rides.length - 1 : undefined,
    rides,
  };
}

export function compact(command: DirectCommand, payload: Row) {
  switch (command) {
    case "poi-text":
    case "poi-around":
    case "poi-detail":
      return { ...fields(payload, "count"), pois: rows(payload.pois).slice(0, 5).map(poi => ({
        ...candidate(poi), ...fields(poi, "type tel"), ...fields(poi.biz_ext, "rating cost opentime"),
      })) };
    case "geocode": return { geocodes: rows(payload.geocodes).slice(0, 5).map(candidate) };
    case "reverse-geocode": {
      const address = payload.regeocode;
      return {
        ...fields(address, "formatted_address"),
        ...fields(isRecord(address) && address.addressComponent, "province city district township adcode"),
      };
    }
    case "ip-location": return fields(payload, "province city adcode rectangle");
    case "weather":
      if (Array.isArray(payload.lives)) return { lives: rows(payload.lives).map(live => fields(live, "city weather temperature winddirection windpower humidity reporttime")) };
      return { forecasts: rows(payload.forecasts).map(day => ({
        ...fields(day, "city reporttime"), casts: rows(day.casts).map(cast => fields(cast, "date dayweather nightweather daytemp nighttemp daywind nightwind daypower nightpower")),
      })) };
    case "distance": return { results: rows(payload.results).map(item => fields(item, "origin_id dest_id distance duration info code")) };
    default: {
      const data = command === "bike-route-coords" ? payload.data : payload.route;
      const route = isRecord(data) ? data : {};
      if (command === "transit-route-coords") return { transits: rows(route.transits).slice(0, 3).map(transitSummary) };
      return {
        ...fields(route, "taxi_cost"),
        paths: rows(route.paths).slice(0, 3).map(path => fields(path, "distance duration strategy tolls traffic_lights")),
      };
    }
  }
}

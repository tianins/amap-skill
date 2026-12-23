import { CliError, ExitCode } from "./config.ts";
import type { DirectCommand } from "./endpoints.ts";

export type RouteCommand = Extract<DirectCommand, `${string}-route-coords`>;
type AddressCommand = RouteCommand extends `${infer Mode}-route-coords` ? `${Mode}-route-address` : never;
export type CommandName = DirectCommand | AddressCommand;
export type Flags = Record<string, string | undefined>;

const coords = "--origin <lon,lat> --destination <lon,lat[|lon,lat…]>";
const addresses = "--origin-address <text> --destination-address <text[|text…]>";
const optionalCities = "[--origin-city <text>] [--destination-city <text>]";
const transitOptions = "[--strategy <0|1|2|3|5>] [--date <YYYY-MM-DD>] [--time <HH:mm>]";
const addressHelp = "名称按 POI 精确匹配，门牌地址自动编码；可用 poi:名称、address:地址 或经纬度。";
const transitHelp = "公交策略：0 最快、1 最经济、2 少换乘、3 少步行、5 不乘地铁。日期和时间指出发时刻。";
const driveHelp = "taxi_cost 为出租车估算（元），不是网约车报价；缺失表示未提供。";

export const COMMAND_HELP_MAP: Record<CommandName, { usage: string; description: string }> = {
  "reverse-geocode": {
    usage: "reverse-geocode --location <lon,lat>",
    description: "Convert coordinates to administrative address fields.",
  },
  geocode: {
    usage: "geocode --address <text> [--city <text>]",
    description: "Convert structured address to coordinates.",
  },
  "ip-location": {
    usage: "ip-location --ip <ipv4>",
    description: "Resolve an IPv4 address to location info.",
  },
  weather: {
    usage: "weather --city <name|adcode> [--extensions <base|all>]",
    description: "Query weather by city name or adcode (default: all).",
  },
  "bike-route-coords": { usage: `bike-route-coords ${coords}`, description: "骑行路线。" },
  "bike-route-address": { usage: `bike-route-address ${addresses} ${optionalCities}`, description: addressHelp },
  "walk-route-coords": { usage: `walk-route-coords ${coords}`, description: "步行路线。" },
  "walk-route-address": { usage: `walk-route-address ${addresses} ${optionalCities}`, description: addressHelp },
  "drive-route-coords": { usage: `drive-route-coords ${coords}`, description: driveHelp },
  "drive-route-address": { usage: `drive-route-address ${addresses} ${optionalCities}`, description: addressHelp + driveHelp },
  "transit-route-coords": {
    usage: `transit-route-coords ${coords} --city <text> --cityd <text> ${transitOptions}`,
    description: transitHelp,
  },
  "transit-route-address": {
    usage: `transit-route-address ${addresses} --origin-city <text> --destination-city <text> ${transitOptions}`,
    description: addressHelp + transitHelp,
  },
  distance: {
    usage: "distance --origins <lon,lat|lon,lat...> --destination <lon,lat> [--type <0|1|3>]",
    description: "Measure distance between origins and destination (default: 1).",
  },
  "poi-text": {
    usage: "poi-text --keywords <text> [--city <text>] [--citylimit <true|false>]",
    description: "Search POI by keyword.",
  },
  "poi-around": {
    usage: "poi-around --location <lon,lat> [--radius <int>] [--keywords <text>]",
    description: "Search POI around a center point (default: 1000 m).",
  },
  "poi-detail": { usage: "poi-detail --id <poi-id>", description: "Query POI details by id." },
};

export const COMMAND_ORDER = Object.keys(COMMAND_HELP_MAP) as CommandName[];
export function isCommandName(value: string): value is CommandName {
  return Object.hasOwn(COMMAND_HELP_MAP, value);
}

const coordinateFlags = ["origin", "destination"];
const addressFlags = ["origin-address", "destination-address", "origin-city", "destination-city"];
const transitFlags = ["strategy", "date", "time"];
const ALLOWED_FLAG_NAMES: Record<CommandName, string[]> = {
  "reverse-geocode": ["location"],
  geocode: ["address", "city"],
  "ip-location": ["ip"],
  weather: ["city", "extensions"],
  "bike-route-coords": coordinateFlags,
  "bike-route-address": addressFlags,
  "walk-route-coords": coordinateFlags,
  "walk-route-address": addressFlags,
  "drive-route-coords": coordinateFlags,
  "drive-route-address": addressFlags,
  "transit-route-coords": [...coordinateFlags, "city", "cityd", ...transitFlags],
  "transit-route-address": [...addressFlags, ...transitFlags],
  distance: ["origins", "destination", "type"],
  "poi-text": ["keywords", "city", "citylimit"],
  "poi-around": ["location", "radius", "keywords"],
  "poi-detail": ["id"],
};

export function isValidCoordinate(value: unknown): value is string {
  if (typeof value !== "string" || !/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(value)) return false;
  const [longitude, latitude] = value.split(",").map(Number);
  return Math.abs(longitude!) <= 180 && Math.abs(latitude!) <= 90;
}

export function validateCommandFlags(command: CommandName, raw: Record<string, string>): Flags {
  function invalid(message: string): never {
    throw new CliError(`Invalid flags for ${command}: ${message}`, ExitCode.PARAM_OR_CONFIG);
  }
  const flags: Flags = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key !== "format" && !ALLOWED_FLAG_NAMES[command].includes(key)) invalid("unknown flag; see --help");
    flags[key] = value.trim() || invalid(`${key} must not be empty`);
  }
  const required = (key: string) => flags[key] ?? invalid(`${key} is required`);
  function choice(key: string, allowed: string[], fallback?: string) {
    const value = flags[key] ?? fallback;
    if (value === undefined) return;
    if (!allowed.includes(value)) invalid(`${key} must be one of ${allowed.join(", ")}`);
    flags[key] = value;
  }
  function coordinate(value: string) {
    if (!isValidCoordinate(value.trim())) invalid("expected longitude,latitude within valid ranges");
  }
  choice("format", ["compact", "raw"]);
  if (command.startsWith("transit-")) {
    choice("strategy", ["0", "1", "2", "3", "5"]);
    required(command === "transit-route-coords" ? "city" : "origin-city");
    required(command === "transit-route-coords" ? "cityd" : "destination-city");
    if (flags.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(flags.time)) invalid("time must be HH:mm");
    if (flags.date) {
      const date = new Date(flags.date);
      if (!/^\d{4}-\d\d-\d\d$/.test(flags.date) || isNaN(date.getTime()) || !date.toISOString().startsWith(flags.date)) {
        invalid("date must be a valid YYYY-MM-DD");
      }
    }
  }
  switch (command) {
    case "reverse-geocode": coordinate(required("location")); break;
    case "geocode": required("address"); break;
    case "ip-location": {
      const parts = required("ip").split(".");
      if (parts.length !== 4 || parts.some(part => !/^\d+$/.test(part) || Number(part) > 255)) invalid("expected IPv4");
      break;
    }
    case "weather": required("city"); choice("extensions", ["base", "all"], "all"); break;
    case "distance":
      required("origins").split("|").forEach(coordinate);
      coordinate(required("destination"));
      choice("type", ["0", "1", "3"], "1");
      break;
    case "poi-text": required("keywords"); choice("citylimit", ["true", "false"], "false"); break;
    case "poi-around":
      coordinate(required("location"));
      flags.radius ??= "1000";
      if (!/^\d+$/.test(flags.radius) || !Number.isSafeInteger(Number(flags.radius)) || Number(flags.radius) <= 0) invalid("radius must be a positive integer");
      break;
    case "poi-detail": required("id"); break;
    default: {
      const byAddress = command.endsWith("-address");
      const origin = required(byAddress ? "origin-address" : "origin");
      const key = byAddress ? "destination-address" : "destination";
      const destinations = required(key).split("|").map(value => value.trim());
      if (origin.includes("|") || destinations.length > 5) invalid("use one origin and 1–5 destinations");
      for (const value of [origin, ...destinations]) {
        if (!byAddress) coordinate(value);
        else if (!value || /^(poi|address):\s*$/.test(value)) invalid("empty route endpoint");
      }
      flags[key] = destinations.join("|");
    }
  }
  return flags;
}

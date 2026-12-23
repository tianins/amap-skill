import { CliError, ExitCode, getAmapApiKey } from "./config.ts";
import { buildEndpointUrl, type DirectCommand, isBusinessSuccess } from "./endpoints.ts";
import { getJsonWithRetry, type HttpGetRequest } from "./http.ts";
import { candidate, compact, rows } from "./summary.ts";
import { isValidCoordinate, type CommandName, type Flags, type RouteCommand } from "./validators.ts";

export interface ExecuteCommandDependencies {
  requestJson?: (request: HttpGetRequest) => Promise<unknown>;
  apiKey?: string;
  timeoutMs?: number;
  retries?: number;
}

const addressRoutes = {
  "bike-route-address": "bike-route-coords",
  "walk-route-address": "walk-route-coords",
  "drive-route-address": "drive-route-coords",
  "transit-route-address": "transit-route-coords",
} as const;

export async function executeCommand(
  command: CommandName,
  flags: Flags,
  dependencies: ExecuteCommandDependencies = {},
): Promise<unknown> {
  const { requestJson = getJsonWithRetry, apiKey = getAmapApiKey(), timeoutMs, retries } = dependencies;
  const { format, ...params } = flags;

  async function request(endpoint: DirectCommand, query: Flags) {
    const payload = await requestJson({
      url: buildEndpointUrl(endpoint), params: { ...query, key: apiKey }, timeoutMs, retries,
    });
    if (!isBusinessSuccess(endpoint, payload)) {
      throw new CliError(`AMap API business error for ${endpoint}.`, ExitCode.API_BUSINESS);
    }
    return payload;
  }

  async function query(endpoint: DirectCommand, args: Flags) {
    const result = await request(endpoint, args);
    return format === "raw" ? result : compact(endpoint, result);
  }

  async function resolve(value: string, city: string | undefined, label: string): Promise<string> {
    if (isValidCoordinate(value.trim())) return value;
    const address = value.startsWith("address:") || (!value.startsWith("poi:") && /\d+号(?:院|楼|室)?$/.test(value));
    const text = value.replace(/^(address|poi):/, "").trim();
    const matches = address
      ? rows((await request("geocode", { address: text, city })).geocodes)
      : rows((await request("poi-text", { keywords: text, city, citylimit: city ? "true" : "false" })).pois);
    const exact = matches.filter(item => item[address ? "formatted_address" : "name"] === text);
    const choices = exact.length ? exact : matches;
    const location = choices[0]?.location;
    if (choices.length === 1 && (address || exact.length) && isValidCoordinate(location)) return location;
    if (!choices.length) throw new CliError(`No location for ${label}. Check city, address or coordinates.`, ExitCode.API_BUSINESS);

    const options = JSON.stringify(choices.slice(0, 5).map(candidate));
    const safe = !/https?:|key\s*=/i.test(options) && !options.includes(apiKey) && !options.includes(encodeURIComponent(apiKey));
    throw new CliError(`Confirm ${label} and retry with coordinates.${safe ? ` ${options}` : ""}`, ExitCode.API_BUSINESS);
  }

  if (!command.includes("-route-")) return query(command as DirectCommand, params);
  const byAddress = command.endsWith("-address");
  const endpoint: RouteCommand = byAddress ? addressRoutes[command as keyof typeof addressRoutes] : command as RouteCommand;
  const city = byAddress ? params["origin-city"] : params.city;
  const cityd = byAddress ? params["destination-city"] : params.cityd;
  const origin = byAddress ? await resolve(params["origin-address"]!, city, "origin") : params.origin!;
  const names = params[byAddress ? "destination-address" : "destination"]!.split("|");
  const destinations = [];
  for (const [index, name] of names.entries()) {
    destinations.push(byAddress ? await resolve(name, cityd, `destination #${index + 1}`) : name);
  }

  const options: Flags = { origin };
  if (endpoint === "drive-route-coords" || endpoint === "transit-route-coords") options.extensions = "all";
  if (endpoint === "transit-route-coords") {
    const { strategy, date, time } = params;
    Object.assign(options, { city, cityd, strategy, date, time });
  }
  const results = [];
  for (const [index, destination] of destinations.entries()) {
    const result = await query(endpoint, { ...options, destination });
    if (destinations.length === 1) return result;
    results.push({ destination: names[index], result });
  }
  return results;
}

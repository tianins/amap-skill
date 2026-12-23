import {
  AMAP_API_BASE_URL,
  CliError,
  DEFAULT_BACKOFF_MS,
  DEFAULT_RETRY_COUNT,
  DEFAULT_TIMEOUT_MS,
  ExitCode,
} from "./config.ts";

export interface HttpGetRequest {
  url: string;
  params: Record<string, string | undefined>;
  timeoutMs?: number;
  retries?: number;
}

export async function getJsonWithRetry(request: HttpGetRequest): Promise<unknown> {
  const url = new URL(request.url);
  if (url.origin !== AMAP_API_BASE_URL) throw new CliError("Invalid endpoint.", ExitCode.INTERNAL);
  for (const [key, value] of Object.entries(request.params)) {
    if (typeof value === "string") url.searchParams.set(key, value);
  }

  const retries = request.retries ?? DEFAULT_RETRY_COUNT;
  for (let attempt = 0; ; attempt++) {
    const signal = AbortSignal.timeout(request.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    let message = "Network request failed.";
    try {
      const response = await fetch(url, { redirect: "error", signal, headers: { Accept: "application/json" } });
      if (response.ok) {
        message = "Invalid JSON response.";
        return await response.json();
      }
      message = `HTTP request failed (${response.status}).`;
      if (response.status < 500 && response.status !== 429) throw new CliError(message, ExitCode.NETWORK);
    } catch (error) {
      if (error instanceof CliError) throw error;
      if (signal.aborted) message = "Network request timed out.";
    }
    if (attempt >= retries) throw new CliError(message, ExitCode.NETWORK);
    await Bun.sleep(DEFAULT_BACKOFF_MS * 2 ** attempt);
  }
}

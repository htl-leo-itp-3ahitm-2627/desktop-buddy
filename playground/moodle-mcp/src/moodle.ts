import type { Config } from "./config.js";

export function appendParams(
  body: URLSearchParams,
  value: unknown,
  key: string,
): void {
  if (Array.isArray(value))
    value.forEach((item, i) => {
      appendParams(body, item, `${key}[${i}]`);
    });
  else if (value !== null && typeof value === "object") {
    for (const [name, item] of Object.entries(value))
      appendParams(body, item, `${key}[${name}]`);
  } else if (value !== undefined && value !== null)
    body.append(key, String(value));
}
export class MoodleClient {
  private token?: string;
  constructor(
    private config: Config,
    private password: () => string,
    private request: typeof fetch = fetch,
    private signal: AbortSignal = new AbortController().signal,
  ) {}

  private async post(
    path: string,
    body: URLSearchParams,
  ): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await this.request(this.config.url + path, {
        method: "POST",
        body,
        redirect: "error",
        signal: AbortSignal.any([this.signal, AbortSignal.timeout(30_000)]),
      });
    } catch {
      throw new Error(
        "Moodle request failed. Check HTTPS connectivity; redirects are rejected.",
      );
    }
    if (!response.ok)
      throw new Error(`Moodle returned HTTP ${response.status}.`);
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new Error(
        "Moodle returned invalid JSON. Check the base URL and web service settings.",
      );
    }
    if (!data || typeof data !== "object")
      throw new Error("Moodle returned an unexpected response.");
    if (
      ("exception" in data && data.exception) ||
      ("error" in data && data.error)
    ) {
      // Never relay server messages: they can contain submitted credentials or tokens.
      throw new Error(
        "Moodle rejected the request. Check credentials, service permissions, and function availability.",
      );
    }
    return data as Record<string, unknown>;
  }
  private async login(): Promise<string> {
    const result = await this.post(
      "/login/token.php",
      new URLSearchParams({
        username: this.config.username,
        password: this.password(),
        service: this.config.service,
      }),
    );
    if (typeof result.token !== "string" || !result.token)
      throw new Error(
        "Moodle did not issue a token. Enable the configured web service.",
      );
    this.token = result.token;
    return result.token;
  }
  async call(
    name: string,
    params: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>> {
    const body = new URLSearchParams({
      wstoken: this.token ?? (await this.login()),
      wsfunction: name,
      moodlewsrestformat: "json",
    });
    for (const [key, value] of Object.entries(params))
      appendParams(body, value, key);
    return this.post("/webservice/rest/server.php", body);
  }
}

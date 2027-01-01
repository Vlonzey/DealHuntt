/** Small browser-side fetch helper with consistent JSON error handling. */

export class ApiClientError extends Error {
  status: number;
  code?: string;
  data: Record<string, unknown>;
  constructor(message: string, status: number, code?: string, data: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

type FetchOptions = Omit<RequestInit, "body"> & { json?: unknown };

export async function apiFetch<T>(url: string, options: FetchOptions = {}): Promise<T> {
  const { json, headers, ...rest } = options;
  const init: RequestInit = { ...rest, headers: { ...(headers ?? {}) } };
  if (json !== undefined) {
    init.method = init.method ?? "POST";
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
    init.body = JSON.stringify(json);
  }
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ApiClientError("Network error. Check your connection and try again.", 0, "NETWORK_ERROR");
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  if (!res.ok) {
    const message = typeof data.error === "string" ? data.error : "Something went wrong. Please try again.";
    throw new ApiClientError(message, res.status, typeof data.code === "string" ? data.code : undefined, data);
  }
  return data as T;
}

export function errorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

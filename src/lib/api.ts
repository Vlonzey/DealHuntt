import { NextResponse } from "next/server";
import type { ZodError, ZodType } from "zod";

export function apiError(message: string, status = 400, code?: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, code, ...(extra ?? {}) }, { status });
}

export function apiOk<T>(data: T, status = 200, headers?: Record<string, string>) {
  return NextResponse.json(data, { status, ...(headers ? { headers } : {}) });
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export function firstIssue(error: ZodError): string {
  return error.issues[0]?.message ?? "Please check the information you entered.";
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<{ data: T; error?: never } | { data?: never; error: NextResponse }> {
  const raw = await readJson(req);
  if (raw === null || typeof raw !== "object") {
    return { error: apiError("Invalid request. Please try again.", 400, "INVALID_BODY") };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { error: apiError(firstIssue(parsed.error), 422, "VALIDATION_ERROR") };
  }
  return { data: parsed.data };
}

/**
 * Basic same-origin check for cookie-authenticated mutating requests.
 * Requests without an Origin header (server-to-server, curl) are governed by
 * their own authentication (session / shared secret).
 */
export function csrfFailure(req: Request): NextResponse | null {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  const origin = req.headers.get("origin");
  if (!origin) return null;
  try {
    const originHost = new URL(origin).host;
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (host && originHost !== host) {
      return apiError("This request came from an unexpected source.", 403, "CSRF_BLOCKED");
    }
  } catch {
    return apiError("This request came from an unexpected source.", 403, "CSRF_BLOCKED");
  }
  return null;
}

export const NO_STORE = { "Cache-Control": "no-store" } as const;

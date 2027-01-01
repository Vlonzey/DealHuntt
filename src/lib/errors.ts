import { prisma } from "./prisma";

export async function logError(input: {
  message: string;
  context?: unknown;
  path?: string;
  userId?: string | null;
  level?: "warn" | "error";
}): Promise<void> {
  try {
    let context: string | undefined;
    if (input.context !== undefined) {
      context =
        typeof input.context === "string"
          ? input.context.slice(0, 2000)
          : JSON.stringify(input.context)?.slice(0, 2000);
    }
    await prisma.errorLog.create({
      data: {
        level: input.level ?? "error",
        message: input.message.slice(0, 500),
        context,
        path: input.path?.slice(0, 300),
        userId: input.userId ?? undefined,
      },
    });
  } catch {
    // Error logging must never take down the request path.
  }
}

export function publicErrorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (process.env.NODE_ENV !== "production" && err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export function errorToMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

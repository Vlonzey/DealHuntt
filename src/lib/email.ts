import { prisma } from "./prisma";
import { logError } from "./errors";

export function emailDeliveryConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export function devLinksVisible(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.SHOW_DEV_EMAIL_LINKS === "true";
}

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

export async function sendEmail(input: { to: string; subject: string; text: string; kind: string }): Promise<{ delivered: boolean }> {
  const configured = emailDeliveryConfigured();
  let outboxId: string | null = null;
  try {
    const row = await prisma.emailOutbox.create({
      data: { to: input.to, subject: input.subject, text: input.text, kind: input.kind, provider: configured ? "resend" : "outbox" },
    });
    outboxId = row.id;
  } catch {
    // Continue to delivery attempt even if outbox logging fails.
  }

  if (!configured) {
    return { delivered: false };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "DEAL HUNT <onboarding@resend.dev>",
        to: [input.to],
        subject: input.subject,
        text: input.text,
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) throw new Error(`Resend responded with ${res.status}`);
    if (outboxId) {
      await prisma.emailOutbox.update({ where: { id: outboxId }, data: { deliveredAt: new Date() } }).catch(() => undefined);
    }
    return { delivered: true };
  } catch (err) {
    if (outboxId) {
      await prisma.emailOutbox.update({ where: { id: outboxId }, data: { error: String(err).slice(0, 300) } }).catch(() => undefined);
    }
    await logError({ message: "Email delivery failed", context: { kind: input.kind, err: String(err) }, level: "warn" });
    return { delivered: false };
  }
}

export async function sendVerificationEmail(user: { email: string; displayName: string }, rawToken: string) {
  const link = `${appUrl()}/verify-email?token=${encodeURIComponent(rawToken)}`;
  const result = await sendEmail({
    to: user.email,
    subject: "Verify your DEAL HUNT email",
    kind: "verification",
    text: `Hi ${user.displayName},\n\nConfirm your email address to finish setting up your DEAL HUNT account:\n${link}\n\nThis link expires in 24 hours. If you didn't create an account, you can ignore this email.\n\n— DEAL HUNT`,
  });
  return { ...result, devLink: !result.delivered && devLinksVisible() ? link : null };
}

export async function sendPasswordResetEmail(user: { email: string; displayName: string }, rawToken: string) {
  const link = `${appUrl()}/reset-password?token=${encodeURIComponent(rawToken)}`;
  const result = await sendEmail({
    to: user.email,
    subject: "Reset your DEAL HUNT password",
    kind: "password_reset",
    text: `Hi ${user.displayName},\n\nWe received a request to reset your password. Use this link within the next hour:\n${link}\n\nIf you didn't request this, you can safely ignore this email — your password won't change.\n\n— DEAL HUNT`,
  });
  return { ...result, devLink: !result.delivered && devLinksVisible() ? link : null };
}

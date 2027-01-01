import type { Metadata } from "next";
import { ForgotPasswordView } from "@/components/auth/forgot-password-view";

export const metadata: Metadata = {
  title: "Forgot password",
  description: "Request a password reset link for your DEAL HUNT account.",
};

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const prefillEmail = typeof sp.email === "string" ? sp.email.slice(0, 160) : "";
  return <ForgotPasswordView initialEmail={prefillEmail} />;
}

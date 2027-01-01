import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth";
import { VerifyEmailView } from "@/components/auth/verify-email-view";

export const metadata: Metadata = {
  title: "Verify email",
  description: "Confirm your email address for DEAL HUNT.",
  robots: { index: false, follow: false },
};

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token.trim().slice(0, 300) : "";
  const user = await getCurrentUser();
  return (
    <VerifyEmailView
      token={token}
      signedIn={Boolean(user)}
      alreadyVerified={Boolean(user?.emailVerified)}
      userEmail={user?.email ?? null}
    />
  );
}

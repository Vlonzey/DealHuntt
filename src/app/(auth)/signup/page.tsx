import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { SignupView } from "@/components/auth/signup-view";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Create a free DEAL HUNT account to save products, track prices and get target-price alerts.",
};

export default async function SignupPage() {
  const user = await getCurrentUser();
  if (user) redirect("/");
  return <SignupView />;
}

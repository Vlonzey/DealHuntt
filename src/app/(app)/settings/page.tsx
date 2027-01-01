import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { SettingsView, type SettingsData } from "@/components/settings/settings-view";

export const metadata: Metadata = {
  title: "Settings",
  description: "Appearance, notifications, shopping preferences, security and account data.",
};

function parseList(raw: string | undefined | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");

  const ent = getEntitlements(user.subscription);
  const prefs = user.preferences;

  const [categories, productBrands, retailers] = await Promise.all([
    prisma.category.findMany({ orderBy: { sortOrder: "asc" }, select: { slug: true, name: true } }),
    prisma.product.findMany({ where: { isActive: true }, distinct: ["brand"], select: { brand: true }, orderBy: { brand: "asc" } }),
    prisma.retailer.findMany({ where: { enabled: true }, orderBy: { name: "asc" }, select: { slug: true, name: true } }),
  ]);

  const data: SettingsData = {
    profile: {
      displayName: user.displayName,
      email: user.email,
      username: user.username,
      isAdmin: user.role === "ADMIN",
    },
    plan: {
      effectivePlan: ent.plan,
      isPlus: ent.isPlus,
      provider: user.subscription?.provider ?? "none",
    },
    preferences: {
      theme: prefs?.theme === "light" || prefs?.theme === "system" ? prefs.theme : "dark",
      accent: prefs?.accent ?? "green",
      density: prefs?.density === "compact" ? "compact" : "comfortable",
      reducedMotion: prefs?.reducedMotion ?? false,
      notifyPriceAlerts: prefs?.notifyPriceAlerts ?? true,
      notifyWishlist: prefs?.notifyWishlist ?? true,
      notifyRecommendations: prefs?.notifyRecommendations ?? false,
      notifySubscription: prefs?.notifySubscription ?? true,
      saveSearchHistory: prefs?.saveSearchHistory ?? true,
      personalization: prefs?.personalization ?? true,
      preferredCategories: parseList(prefs?.preferredCategories),
      preferredBrands: parseList(prefs?.preferredBrands),
      preferredRetailers: parseList(prefs?.preferredRetailers),
      minPrice: prefs?.minPrice ?? null,
      maxPrice: prefs?.maxPrice ?? null,
    },
    options: {
      categories,
      brands: productBrands.map((b) => b.brand),
      retailers,
    },
  };

  return <SettingsView data={data} />;
}

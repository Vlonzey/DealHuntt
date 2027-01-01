import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getEntitlements } from "@/lib/entitlements";
import { ACCENTS } from "@/lib/constants";

const accentIds = ACCENTS.map((a) => a.id) as [string, ...string[]];

const schema = z.object({
  theme: z.enum(["dark", "light", "system"]).optional(),
  accent: z.enum(accentIds).optional(),
  density: z.enum(["comfortable", "compact"]).optional(),
  reducedMotion: z.boolean().optional(),
  notifyPriceAlerts: z.boolean().optional(),
  notifyWishlist: z.boolean().optional(),
  notifyRecommendations: z.boolean().optional(),
  notifySubscription: z.boolean().optional(),
  saveSearchHistory: z.boolean().optional(),
  personalization: z.boolean().optional(),
  preferredCategories: z.array(z.string().max(60)).max(12).optional(),
  preferredBrands: z.array(z.string().max(60)).max(20).optional(),
  preferredRetailers: z.array(z.string().max(60)).max(20).optional(),
  minPrice: z.number().int().min(0).max(100_000_000).nullable().optional(),
  maxPrice: z.number().int().min(0).max(100_000_000).nullable().optional(),
});

export async function PATCH(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to change preferences.", 401, "UNAUTHENTICATED");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;
  const input = parsed.data;
  const ent = getEntitlements(user.subscription);

  if (input.accent) {
    const accent = ACCENTS.find((a) => a.id === input.accent);
    if (accent?.plusOnly && !ent.isPlus) {
      return apiError(`${accent.label} accent is a DEAL HUNT PLUS feature. Upgrade to unlock every accent color.`, 403, "UPGRADE_REQUIRED", {
        isPlus: false,
      });
    }
  }

  if (!ent.isPlus) {
    if (input.personalization === true) {
      return apiError("Personalized recommendations and shopping preferences are a DEAL HUNT PLUS feature.", 403, "UPGRADE_REQUIRED", {
        isPlus: false,
      });
    }
    const touchesPersonalization =
      input.preferredCategories !== undefined ||
      input.preferredBrands !== undefined ||
      input.preferredRetailers !== undefined ||
      input.minPrice !== undefined ||
      input.maxPrice !== undefined;
    if (touchesPersonalization) {
      return apiError("Shopping preferences for personalized recommendations are a DEAL HUNT PLUS feature.", 403, "UPGRADE_REQUIRED", {
        isPlus: false,
      });
    }
  }

  const data: Record<string, unknown> = {};
  if (input.theme !== undefined) data.theme = input.theme;
  if (input.accent !== undefined) data.accent = input.accent;
  if (input.density !== undefined) data.density = input.density;
  if (input.reducedMotion !== undefined) data.reducedMotion = input.reducedMotion;
  if (input.notifyPriceAlerts !== undefined) data.notifyPriceAlerts = input.notifyPriceAlerts;
  if (input.notifyWishlist !== undefined) data.notifyWishlist = input.notifyWishlist;
  if (input.notifyRecommendations !== undefined) data.notifyRecommendations = input.notifyRecommendations;
  if (input.notifySubscription !== undefined) data.notifySubscription = input.notifySubscription;
  if (input.saveSearchHistory !== undefined) data.saveSearchHistory = input.saveSearchHistory;
  if (input.personalization !== undefined) data.personalization = input.personalization;

  if (input.preferredCategories !== undefined) {
    const known = await prisma.category.findMany({ select: { slug: true } });
    const allowed = new Set(known.map((c) => c.slug));
    data.preferredCategories = JSON.stringify([...new Set(input.preferredCategories.filter((c) => allowed.has(c)))]);
  }
  if (input.preferredBrands !== undefined) {
    data.preferredBrands = JSON.stringify([...new Set(input.preferredBrands.map((b) => b.trim()).filter(Boolean))].slice(0, 20));
  }
  if (input.preferredRetailers !== undefined) {
    const known = await prisma.retailer.findMany({ select: { slug: true } });
    const allowed = new Set(known.map((r) => r.slug));
    data.preferredRetailers = JSON.stringify([...new Set(input.preferredRetailers.filter((r) => allowed.has(r)))]);
  }
  if (input.minPrice !== undefined) data.minPrice = input.minPrice;
  if (input.maxPrice !== undefined) data.maxPrice = input.maxPrice;

  if (input.minPrice != null && input.maxPrice != null && input.minPrice > input.maxPrice) {
    return apiError("Minimum price cannot be higher than maximum price.", 422, "VALIDATION_ERROR");
  }

  if (Object.keys(data).length === 0) return apiOk({ ok: true });

  await prisma.userPreferences.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...data },
    update: data,
  });

  return apiOk({ ok: true });
}

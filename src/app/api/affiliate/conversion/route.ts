import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";

const schema = z.object({
  subId: z.string().min(3).max(120),
  valueCents: z.number().int().min(0).max(100_000_000).optional(),
  currency: z.string().length(3).optional(),
});

function secretMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Affiliate conversion postback. Affiliate networks call this endpoint with
 * the click sub-ID (sent to them as the configured AFFILIATE_SUBID_PARAM) and
 * a shared secret in the x-affiliate-secret header (or ?secret= query).
 */
export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const expected = process.env.AFFILIATE_CONVERSION_SECRET;
  if (!expected) {
    return apiError("Affiliate conversion postbacks are not configured on this deployment.", 503, "NOT_CONFIGURED");
  }
  const provided = req.headers.get("x-affiliate-secret") ?? new URL(req.url).searchParams.get("secret") ?? "";
  if (!provided || !secretMatches(provided, expected)) {
    return apiError("Invalid affiliate secret.", 401, "UNAUTHORIZED");
  }
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;

  const click = await prisma.affiliateClick.findUnique({ where: { subId: parsed.data.subId } });
  if (!click) return apiError("Unknown click reference.", 404, "CLICK_NOT_FOUND");
  if (click.converted) {
    return apiOk({ ok: true, duplicate: true, message: "Conversion was already recorded." });
  }
  const value = parsed.data.valueCents ?? null;
  await prisma.affiliateClick.update({
    where: { id: click.id },
    data: {
      converted: true,
      conversionValue: value,
      conversionCurrency: value != null ? (parsed.data.currency ?? "USD").toUpperCase() : null,
      convertedAt: new Date(),
    },
  });
  return apiOk({ ok: true, duplicate: false, message: "Conversion recorded." });
}

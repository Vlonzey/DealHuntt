import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { trackEvent } from "@/lib/analytics";
import { logError } from "@/lib/errors";
import { validateDestination } from "@/lib/outbound";

/**
 * Outbound offer redirect.
 *
 * Only verified, non-demo offers from connected retailers are redirected, and
 * only to an exact, validated https product destination:
 *  - CheapShark offers must carry a dealID and route through the official
 *    CheapShark deal redirect for that exact deal.
 *  - Apple and licensed-feed offers must be exact product URLs on an allowed
 *    https host (optionally an affiliate URL). Affiliate URLs may contain a
 *    {subId} placeholder that is replaced with the click reference.
 *
 * If an exact destination is unavailable or invalid, the shopper is sent back
 * to the product page with an explanation instead of being routed to a
 * retailer homepage.
 */

function productRedirect(req: Request, slug: string, reason: string): NextResponse {
  const target = new URL(`/products/${encodeURIComponent(slug)}`, req.url);
  target.searchParams.set("offer", reason);
  return NextResponse.redirect(target);
}

export async function GET(req: Request, { params }: { params: Promise<{ offerId: string }> }) {
  const { offerId } = await params;
  try {
    const offer = await prisma.offer.findUnique({
      where: { id: offerId },
      include: {
        product: { select: { slug: true, isDemo: true, isActive: true } },
        retailer: { select: { id: true, slug: true, website: true, isDemo: true, status: true, enabled: true, provider: true } },
      },
    });
    if (!offer) {
      return NextResponse.redirect(new URL("/discover?offer=not-found", req.url));
    }
    const slug = offer.product.slug;
    if (offer.isDemo || offer.retailer.isDemo || offer.product.isDemo) {
      return productRedirect(req, slug, "demo-unavailable");
    }
    if (!offer.product.isActive) return productRedirect(req, slug, "unavailable");
    if (offer.retailer.status !== "CONNECTED" || !offer.retailer.enabled) {
      return productRedirect(req, slug, "retailer-unavailable");
    }

    // Resolve the exact destination for this offer.
    let rawDestination: string | null = null;
    let trackingTemplate: string | null = null;
    if (offer.retailer.provider === "cheapshark") {
      const dealId = offer.providerDealId?.trim() ?? "";
      if (!dealId) return productRedirect(req, slug, "url-unavailable");
      try {
        const base = validateDestination(offer.url);
        if (!base || base.hostname !== "www.cheapshark.com" || base.pathname !== "/redirect") {
          return productRedirect(req, slug, "url-unavailable");
        }
        if (base.searchParams.get("dealID") !== dealId) {
          return productRedirect(req, slug, "url-unavailable");
        }
        rawDestination = base.toString();
      } catch {
        return productRedirect(req, slug, "url-unavailable");
      }
    } else {
      const direct = validateDestination(offer.url);
      if (!direct) return productRedirect(req, slug, "url-unavailable");
      if (offer.destinationHost && offer.destinationHost.toLowerCase() !== direct.hostname.toLowerCase()) {
        return productRedirect(req, slug, "url-unavailable");
      }
      if (offer.affiliateUrl) {
        const affiliate = validateDestination(offer.affiliateUrl.replace("{subId}", "dh"));
        if (affiliate) trackingTemplate = offer.affiliateUrl;
      }
      rawDestination = trackingTemplate ? trackingTemplate.replace("{subId}", "pending") : direct.toString();
    }

    const user = await getCurrentUser();
    const subId = `dh_${Date.now().toString(36)}_${randomBytes(8).toString("hex")}`;
    const finalDestination = trackingTemplate ? trackingTemplate.replace(/\{subId\}/g, subId) : rawDestination;
    const validated = validateDestination(finalDestination);
    if (!validated) return productRedirect(req, slug, "url-unavailable");

    const click = await prisma.affiliateClick.create({
      data: {
        offerId: offer.id,
        retailerId: offer.retailerId,
        userId: user?.id ?? null,
        destinationUrl: validated.toString(),
        subId,
      },
    });

    await trackEvent({
      type: "DEAL_CLICK",
      userId: user?.id ?? null,
      entityType: "product",
      entityId: slug,
      metadata: {
        offerId: offer.id,
        retailer: offer.retailer.slug,
        price: offer.price,
        clickId: click.id,
      },
      path: `/go/${offer.id}`,
    });

    return NextResponse.redirect(validated.toString());
  } catch (err) {
    await logError({ message: "Offer redirect failed", context: String(err), path: `/go/${offerId}` });
    return NextResponse.redirect(new URL("/discover?offer=error", req.url));
  }
}

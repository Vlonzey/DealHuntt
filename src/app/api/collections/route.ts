import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { createCollection, WishlistError } from "@/lib/wishlist";

const schema = z.object({
  name: z.string().trim().min(2, "Give your collection a name of at least 2 characters.").max(60, "Name is too long."),
  description: z.string().max(200, "Description is too long.").nullable().optional(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const collections = await prisma.collection.findMany({
    where: { userId: user.id },
    include: { _count: { select: { items: true } } },
    orderBy: { createdAt: "asc" },
  });
  return apiOk({
    collections: collections.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      itemCount: c._count.items,
      createdAt: c.createdAt.toISOString(),
    })),
  });
}

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to create collections.", 401, "UNAUTHENTICATED");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;
  try {
    const collection = await createCollection(user, parsed.data);
    return apiOk({ collection }, 201);
  } catch (err) {
    if (err instanceof WishlistError) return apiError(err.message, err.status, err.code, err.extra);
    return apiError("Couldn't create that collection. Please try again.", 500, "COLLECTION_FAILED");
  }
}

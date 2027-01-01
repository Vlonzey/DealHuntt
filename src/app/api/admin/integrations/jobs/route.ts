import { apiError, apiOk } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getRecentSyncJobs } from "@/lib/integrations";

export const dynamic = "force-dynamic";

export async function GET() {
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "ADMIN") return apiError("Administrator access is required.", 403, "FORBIDDEN");
  const jobs = await getRecentSyncJobs(12);
  return apiOk({ jobs });
}

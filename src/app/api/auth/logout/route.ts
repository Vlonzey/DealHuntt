import { apiOk, csrfFailure } from "@/lib/api";
import { destroyCurrentSession } from "@/lib/auth";

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  await destroyCurrentSession();
  return apiOk({ ok: true });
}

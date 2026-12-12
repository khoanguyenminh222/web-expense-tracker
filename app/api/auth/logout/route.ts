import {
  clearSessionCookie,
  getAuthenticatedUser,
  revokeSession,
  revokeUserSessions,
} from "@/lib/auth";
import type { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  try {
    let scope: "current" | "others" | "all" = "current";
    try {
      const body = (await request.json()) as Record<string, unknown>;
      if (body?.scope === "others" || body?.scope === "all") {
        scope = body.scope;
      }
    } catch {
      // Empty body defaults to revoking current session only
    }

    if (scope === "others" || scope === "all") {
      const user = await getAuthenticatedUser(request);
      if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });
      const revokedCount = await revokeUserSessions(
        user.id,
        scope === "others" ? user.sessionTokenHash : undefined,
      );
      if (scope === "all") {
        return clearSessionCookie(Response.json({ ok: true, revokedCount }));
      }
      return Response.json({ ok: true, revokedCount });
    }

    await revokeSession(request);
    return clearSessionCookie(Response.json({ ok: true }));
  } catch (error) {
    console.error("Session revocation failed", error);
    return Response.json({ error: "Could not sign out." }, { status: 500 });
  }
}

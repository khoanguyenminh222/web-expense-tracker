import { getAuthenticatedUser } from "@/lib/auth";
import type { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });
    return Response.json({ user: { id: user.id.toString(), email: user.email } });
  } catch (error) {
    console.error("Session lookup failed", error);
    return Response.json({ error: "Could not check session." }, { status: 500 });
  }
}

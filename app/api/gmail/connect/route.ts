import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "crypto";
import { GMAIL_SCOPE, googleEnv } from "@/lib/gmail";

export async function GET(req: NextRequest) {
  const { id } = googleEnv();
  const state = randomBytes(16).toString("hex");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: id,
    redirect_uri: `${req.nextUrl.origin}/api/gmail/callback`,
    response_type: "code",
    scope: GMAIL_SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    login_hint: process.env.GMAIL_ALLOWED ?? "",
    state,
  }).toString();
  const res = NextResponse.redirect(url);
  res.cookies.set("gmail_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/gmail" });
  return res;
}

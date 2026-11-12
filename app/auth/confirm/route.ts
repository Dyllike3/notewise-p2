import { NextRequest, NextResponse } from "next/server";
import { serverAuth } from "../../../src/auth/server";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  let confirmed = false;
  if (token && token.length <= 512 && type === "email") {
    const client = await serverAuth("write");
    if (client) {
      try {
        const { data, error } = await client.auth.verifyOtp({ token_hash: token, type });
        confirmed = !error && !!data.session;
      } catch {
        // An expired link or provider outage leaves the workspace protected.
      }
    }
  }
  const response = NextResponse.redirect(new URL(confirmed ? "/projects" : "/login?confirmation=failed", request.url), 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

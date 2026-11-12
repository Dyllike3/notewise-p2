import { NextRequest, NextResponse } from "next/server";
import { authClient, verifiedUserId } from "./src/auth/provider";

export async function proxy(request: NextRequest) {
  // Accumulate cookie changes even if verification ultimately redirects.
  const updated = new NextResponse();
  const client = authClient({
    getAll: () => request.cookies.getAll(),
    setAll: updates => {
      for (const { name, value, options } of updates) {
        request.cookies.set(name, value);
        updated.cookies.set(name, value, options);
      }
    },
  });
  const id = await verifiedUserId(client);
  const protectedPath = request.nextUrl.pathname.startsWith("/projects");
  const response = protectedPath && !id
    ? NextResponse.redirect(new URL("/login", request.url))
    : NextResponse.next({ request });
  for (const cookie of updated.cookies.getAll()) response.cookies.set(cookie);
  response.headers.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  return response;
}

export const config = { matcher: ["/projects/:path*", "/login", "/auth/confirm"] };

import "server-only";
import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";

export function authClient(cookies: CookieMethodsServer) {
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key } = process.env;
  if (!url || !key || !URL.canParse(url)) return null;
  const endpoint = new URL(url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
  if (!(endpoint.protocol === "https:" || (local && endpoint.protocol === "http:"))) return null;
  return createServerClient(url, key, {
    cookies,
    cookieOptions: { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" },
  });
}

// Only the SDK's signature-verified claims can select a workspace owner.
export async function verifiedUserId(client: ReturnType<typeof authClient>) {
  if (!client) return null;
  try {
    const { data, error } = await client.auth.getClaims();
    const claims = data?.claims;
    if (error || claims?.role !== "authenticated" || claims.is_anonymous ||
        typeof claims.sub !== "string" || !claims.sub) return null;
    return claims.sub;
  } catch {
    return null;
  }
}

import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authClient, verifiedUserId } from "./provider";

// Server Actions and Route Handlers can write cookies. Server Components read
// the refreshed request cookies forwarded by proxy.ts.
export async function serverAuth(cookieAccess: "read" | "write") {
  const jar = await cookies();
  return authClient({
    getAll: () => jar.getAll(),
    setAll: updates => {
      if (cookieAccess === "write") {
        for (const { name, value, options } of updates) jar.set(name, value, options);
      }
    },
  });
}

// Route Handlers can map null to the contract's 401 and use this same
// request-scoped client for ownership checks under the user's RLS policies.
export async function authenticatedUser(cookieAccess: "read" | "write" = "read") {
  const client = await serverAuth(cookieAccess);
  const id = await verifiedUserId(client);
  return id && client ? { id, client } : null;
}

export async function requirePageUser() {
  const user = await authenticatedUser();
  if (!user) redirect("/login");
  return user.id;
}

// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { authenticate, signOut } from "../../app/login/actions";
import { GET } from "../../app/auth/confirm/route";

const { auth, serverAuth, revalidatePath } = vi.hoisted(() => ({
  auth: { signInWithPassword: vi.fn(), signUp: vi.fn(), signOut: vi.fn(), verifyOtp: vi.fn() },
  serverAuth: vi.fn(), revalidatePath: vi.fn(),
}));
vi.mock("../../src/auth/server", () => ({ serverAuth }));
vi.mock("next/cache", () => ({ revalidatePath }));
beforeEach(() => { vi.resetAllMocks(); serverAuth.mockResolvedValue({ auth }); });

function form(mode: string) {
  const data = new FormData();
  data.set("mode", mode);
  data.set("email", " reader@example.test ");
  data.set("password", crypto.randomUUID());
  return data;
}

it("rejects an invalid sign-up before contacting Supabase", async () => {
  const data = form("signup");
  data.set("password", "short");
  expect((await authenticate({}, data)).error).toMatch(/8 characters/);
  expect(serverAuth).not.toHaveBeenCalled();
});

it("asks the user to confirm email when signup succeeds without a session", async () => {
  auth.signUp.mockResolvedValue({ data: { session: null }, error: null });
  const data = form("signup");
  const result = await authenticate({}, data);
  expect(result.notice).toMatch(/confirmation/);
  expect(auth.signUp).toHaveBeenCalledWith({ email: "reader@example.test", password: data.get("password") });
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("rejects invalid credentials without disclosing provider details", async () => {
  auth.signInWithPassword.mockResolvedValue({ error: { status: 400, message: "provider detail" } });
  const result = await authenticate({}, form("signin"));
  expect(result.error).toMatch(/unable to sign in/i);
  expect(result.error).not.toContain("provider detail");
});

it.each(["signin", "signup"])("invalidates the router cache on a successful %s with a session", async mode => {
  auth.signInWithPassword.mockResolvedValue({ data: { session: {} }, error: null });
  auth.signUp.mockResolvedValue({ data: { session: {} }, error: null });
  await expect(authenticate({}, form(mode))).rejects.toThrow(/NEXT_REDIRECT/);
  expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
});

it("reports sign-out failure and invalidates cached workspace pages after a successful retry", async () => {
  auth.signOut.mockResolvedValueOnce({ error: {} }).mockResolvedValueOnce({ error: null });
  expect((await signOut()).error).toMatch(/try again/i);
  expect(revalidatePath).not.toHaveBeenCalled();
  await expect(signOut()).rejects.toThrow(/NEXT_REDIRECT/);
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
});

it("exchanges an email token once and uses fixed same-origin destinations", async () => {
  const req = new NextRequest("http://localhost/auth/confirm?token_hash=sample&type=email&next=https://example.test");
  auth.verifyOtp.mockResolvedValueOnce({ data: { session: {} }, error: null }).mockResolvedValueOnce({ error: {} });
  expect((await GET(req)).headers.get("location")).toBe("http://localhost/projects");
  expect(auth.verifyOtp).toHaveBeenCalledWith({ type: "email", token_hash: "sample" });
  const failed = await GET(req);
  expect(failed.headers.get("location")).toBe("http://localhost/login?confirmation=failed");
  expect(failed.headers.get("cache-control")).toContain("no-store");
});

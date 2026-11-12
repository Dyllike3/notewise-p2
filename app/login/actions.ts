"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { serverAuth } from "../../src/auth/server";

export type AuthFeedback = { error?: string; notice?: string; email?: string };
const unavailable = "Authentication is unavailable. Please try again later.";

export async function authenticate(_previous: AuthFeedback, form: FormData): Promise<AuthFeedback> {
  const mode = form.get("mode");
  const input = form.get("email");
  const email = typeof input === "string" ? input.trim() : "";
  const password = form.get("password");
  if (mode !== "signin" && mode !== "signup") return { error: "Choose sign in or sign up." };
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Enter a valid email address." };
  }
  if (typeof password !== "string" || !password || password.length > 1024) {
    return { email, error: "Enter a password of up to 1024 characters." };
  }
  if (mode === "signup" && password.length < 8) {
    return { email, error: "Use at least 8 characters for your new password." };
  }
  const client = await serverAuth("write");
  if (!client) return { email, error: unavailable };
  try {
    const { data, error } = mode === "signup"
      ? await client.auth.signUp({ email, password })
      : await client.auth.signInWithPassword({ email, password });
    if (error) {
      if (error.status === 429) return { email, error: "Too many attempts. Wait a moment and try again." };
      if (!error.status || error.status >= 500) return { email, error: unavailable };
      return { email, error: mode === "signin" ? "Unable to sign in. Check your email, password and email confirmation."
        : "Unable to sign up. Check your details and try again." };
    }
    if (!data.session) {
      return mode === "signup" ? { email, notice: "Check your email for a confirmation link." } : { email, error: unavailable };
    }
  } catch {
    return { email, error: unavailable };
  }
  revalidatePath("/", "layout");
  redirect("/projects");
}

export async function signOut(): Promise<AuthFeedback> {
  const client = await serverAuth("write");
  if (!client) return { error: unavailable };
  try {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) return { error: "Sign-out failed. Please try again." };
  } catch {
    return { error: unavailable };
  }
  revalidatePath("/", "layout");
  redirect("/login");
}

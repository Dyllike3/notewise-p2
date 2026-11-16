import { redirect } from "next/navigation";
import { authenticatedUser } from "../../src/auth/server";
import LoginForm from "./login-form";

export const metadata = { title: "Account access · NoteWise" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ confirmation?: string }> }) {
  if (await authenticatedUser()) redirect("/projects");
  const failed = (await searchParams).confirmation === "failed";
  return <main className="workspace-width page">
    <div className="mx-auto max-w-md">
      {failed && <p role="alert">We couldn’t confirm this link. Check your latest confirmation email.</p>}
      <LoginForm />
    </div>
  </main>;
}

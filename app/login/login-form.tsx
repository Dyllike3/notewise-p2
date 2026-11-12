"use client";

import { useActionState, useEffect, useState } from "react";
import { clearInactiveWorkspaces } from "../../src/api/mock-workspace-client";
import { authenticate, type AuthFeedback } from "./actions";

function Credentials({ signup, switchMode }: { signup: boolean; switchMode: () => void }) {
  const [state, action, pending] = useActionState(authenticate, {} as AuthFeedback);
  const title = signup ? "Sign up" : "Sign in";
  return <>
    <h1>{title}</h1>
    <form action={action} aria-busy={pending} className="surface inset form-stack mt-6">
      <input type="hidden" name="mode" value={signup ? "signup" : "signin"} />
      <label>Email<input type="email" name="email" autoComplete="email" required maxLength={254} defaultValue={state.email} /></label>
      <label>Password<input type="password" name="password" required minLength={signup ? 8 : 1}
        maxLength={1024} autoComplete={signup ? "new-password" : "current-password"} /></label>
      {signup && <p className="muted">Use at least 8 characters.</p>}
      {state.error && <p role="alert">{state.error}</p>}
      {(pending || state.notice) && <p role="status">{pending ? "Contacting authentication service…" : state.notice}</p>}
      <div className="actions">
        <button className="primary" disabled={pending}>{title}</button>
        <button type="button" onClick={switchMode} disabled={pending}>{signup ? "Sign in" : "Sign up"}</button>
      </div>
    </form>
  </>;
}

export default function LoginForm() {
  useEffect(() => { clearInactiveWorkspaces(); }, []);
  const [signup, setSignup] = useState(false);
  return <Credentials key={String(signup)} signup={signup} switchMode={() => setSignup(!signup)} />;
}

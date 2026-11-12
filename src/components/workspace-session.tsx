"use client";

import { useActionState, useEffect, useMemo, type ReactNode } from "react";
import { signOut, type AuthFeedback } from "../../app/login/actions";
import { clearInactiveWorkspaces, createMockWorkspaceClient } from "../api/mock-workspace-client";
import { WorkspaceContext } from "./workspace-context";

export function WorkspaceSession({ userId, children }: { userId: string; children: ReactNode }) {
  useEffect(() => { clearInactiveWorkspaces(userId); }, [userId]);
  const client = useMemo(() => createMockWorkspaceClient(userId), [userId]);
  const [state, action, pending] = useActionState<AuthFeedback, FormData>(signOut, {});
  return <WorkspaceContext.Provider key={userId} value={client}>
    <div className="workspace-width flex flex-wrap items-center justify-end gap-4 pt-3">
      <span className="mock-notice">Mock data · this tab only · cleared at sign-out</span>
      <form action={action}>
        <button className="cursor-pointer underline" disabled={pending}>{pending ? "Signing out…" : "Sign out"}</button>
        {state.error && <p role="alert">{state.error}</p>}
      </form>
    </div>
    {children}
  </WorkspaceContext.Provider>;
}

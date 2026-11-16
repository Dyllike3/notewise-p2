# Keyboard, mobile and account-isolation validation

The global skip link moves focus past the header to the content wrapper. Keyboard users get a visible focus outline. Form controls maintain a 44px target height; radio/checkbox controls retain their native geometry. Dialogs fit small screens and scroll within the viewport. Reduced-motion preferences suppress animation and smooth scrolling.

Quick Capture validation focuses the offending text or hint Type and associates its exact error using aria-invalid/aria-describedby. Saving exposes aria-busy and acknowledged completion is an atomic status announcement. Editing clears invalid state. Existing immutable-save and same-key retry behavior remains intact.

Browser checks exercise the native delete confirmation's initial Cancel focus, focus containment and Escape return without deleting a Project; workspace tab Home/End navigation; text and hint validation focus; keyboard Capture save; viewport overflow. These are actual Next pages using a signed ephemeral Auth fixture and explicitly intercepted browser APIs. They do not claim to test the database.

The normal disposable-Supabase E2E suite separately checks keyboard confirmation/validation and signs out account A, signs in account B and verifies A's Project and Capture cannot be reopened. Existing server/RLS tests remain enabled. No test uses paid AI.

## Integrating the five independent frontend PRs

All five branches target `feature/issue-9-reevaluation`, not each other or the initial main branch. Review and merge with the teammate. Preserve all five package scripts, CI browser checks, workspace links and additive style/documentation sections if Git reports conflicts. The shared HTTP metadata helper and receipt hook are intentionally identical between the relevant branches.

Validate the combined result with lint, typecheck, unit tests, a production build, each `test:overview`, `test:runs`, `test:review`, `test:summary`, `test:accessibility`, and the normal disposable-Supabase E2E suite. Each isolated suite starts its own loopback servers; run them sequentially because some share the Auth port. Local integration verification is recorded separately from individual-PR hosted CI.

Do not treat code completion as partner review, deployment or final course submission. Genuine partner reviews, standups, retrospective, deployment/demo and each person's reflection remain human deliverables.

import Link from "next/link";
export const metadata = { title: "Workspace guide · NoteWise" };
export default function WorkspaceGuide() {
  return <main className="workspace-width page"><Link href="/projects">← Your Projects</Link><h1>Your knowledge workspace</h1>
    <section className="surface inset summary-result"><h2>1. Save an original Capture</h2><p>Write a thought, question or note. Saving preserves your original wording before organization. Auto Detect lets the proposal suggest a Type; Preferred Type is advisory, while Locked Type preserves your choice.</p>
      <h2>2. Organize deliberately</h2><p>New uses unprocessed Captures. Selected uses the items you choose. All can revisit older Records and requires confirmation. Supporting context informs proposals but does not become a modification target. Starting freezes the scope; processing or resuming a checkpoint may call AI.</p>
      <h2>3. Review the evidence</h2><p>Compare each proposed change with its source. Edit, accept or reject it. Only accepted changes become Records. A Decision needs your explicit confirmation; changing a locked Type needs an explicit unlock. Reopening saved work only reads it.</p>
      <h2>4. Keep Topics controlled</h2><p>Choose an approved Topic or Unassigned. Suggested labels are not automatically approved. Preview a merge, check its affected Record count and confirm before combining Topics. Records and original Captures remain preserved.</p>
      <h2>5. Read a cited Summary</h2><p>Opening Summary reads the last saved result. Refresh Summary explicitly requests synthesis and never approves proposals or edits Records. Each citation opens its source; Record citations identify a version, while Captures preserve their original wording.</p>
      <p>Coverage shows considered versus eligible sources. A bounded recent window can omit older or longer documents. An empty result means there was insufficient supported evidence; it does not mean your Project is empty. Stale summaries suppress unsupported claims after evidence changes.</p>
      <h2>Recover safely</h2><p>Keep the view open after a network interruption and use its retry control to reconcile the original submission. If versions conflict, reload the evidence and review your retained draft before submitting again. Drafts that were never saved do not survive closing or reloading the page.</p></section>
  </main>;
}

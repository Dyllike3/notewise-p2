import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Projects Dashboard · NoteWise",
  description: "NoteWise is a living project workspace.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">Skip to main content</a>
        <header className="border-b border-stone-300">
          <div className="workspace-width flex items-center gap-3 py-5">
            <span aria-hidden="true" className="h-6 w-5 rounded-r-sm border-l-4 border-emerald-900 bg-emerald-700" />
            <span className="font-serif text-2xl font-semibold tracking-tight">
              NoteWise
            </span>
          </div>
        </header>
        {process.env.NOTEWISE_DEMO_FIXTURE === "1" && process.env.AI_BASE_URL === "http://127.0.0.1:3288/v1" && (
          <p className="workspace-width py-2"><strong>Local rehearsal</strong> · Deterministic AI fixture. Auth and database requests use local services.</p>
        )}
        <div id="main-content" tabIndex={-1}>{children}</div>
      </body>
    </html>
  );
}

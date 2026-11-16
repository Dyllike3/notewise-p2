"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import type { Project } from "../types/api";
import { useWorkspaceClient } from "./workspace-context";
import { useProjects, errorMessage } from "./workspace-data";
import { projectFieldError } from "../workspace-fields";

function ProjectCard({ project, refresh, onDeleted }: { project: Project; refresh: () => void; onDeleted: () => void }) {
  const workspaceClient = useWorkspaceClient();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(project.name);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const projectLink = useRef<HTMLAnchorElement>(null);
  const path = { projectId: project.id };

  async function rename(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const invalid = projectFieldError("name", name);
    if (invalid) { setError(invalid); return; }
    setBusy(true);
    setError("");
    try {
      await workspaceClient.updateProject({ path, body: { name } });
      setRenaming(false);
      projectLink.current?.focus();
      refresh();
    } catch (cause) {
      setError(errorMessage(cause, "Unable to rename project. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await workspaceClient.deleteProject({ path, query: { confirm: true } });
      dialog.current?.close();
      onDeleted();
    } catch (cause) {
      dialog.current?.close();
      setError(errorMessage(cause, "Unable to delete project. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="surface project-card">
      <h3><Link ref={projectLink} className="project-title" href={`/projects/${project.id}`}>{project.name}</Link></h3>
      {project.description && <p className="muted whitespace-pre-wrap">{project.description}</p>}
      {renaming ? (
        <form onSubmit={rename} className="form-stack">
          <label>New project name<input autoFocus readOnly={busy} value={name} onChange={e => setName(e.target.value)} /></label>
          <div className="actions">
            <button className="primary" disabled={busy}>Save name</button>
            <button type="button" disabled={busy} onClick={() => { setRenaming(false); setError(""); projectLink.current?.focus(); }}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="actions">
          <button onClick={() => { setName(project.name); setError(""); setRenaming(true); }}>Rename</button>
          <button onClick={() => dialog.current?.showModal()}>Delete project</button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <dialog ref={dialog} role="alertdialog" onCancel={event => { if (busy) event.preventDefault(); }}
        onKeyDown={event => {
          if (event.key !== "Tab") return;
          const controls = event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
          const first = controls[0], last = controls[controls.length - 1];
          if (!first) { event.preventDefault(); return; }
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }} aria-labelledby={`delete-${project.id}`} aria-describedby={`consequence-${project.id}`}>
        <h2 id={`delete-${project.id}`}>Delete {project.name}?</h2>
        <p id={`consequence-${project.id}`}>This removes the project and all its captures and records.</p>
        <div className="actions">
          <button autoFocus disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="danger" disabled={busy} onClick={remove}>Delete project</button>
        </div>
      </dialog>
    </li>
  );
}

export default function ProjectsDashboard() {
  const workspaceClient = useWorkspaceClient();
  const [revision, setRevision] = useState(0);
  const projects = useProjects(revision);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = () => setRevision(value => value + 1);
  function onDeleted() {
    listHeading.current?.focus();
    refresh();
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (busy || projects.state !== "ready") return;
    const invalid = projectFieldError("name", name) ||
      (description.trim() && projectFieldError("description", description));
    if (invalid) { setError(invalid); return; }
    setBusy(true);
    setError("");
    try {
      await workspaceClient.createProject({ body: { name, description: description.trim() || null } });
      setName("");
      setDescription("");
      refresh();
    } catch (cause) {
      setError(errorMessage(cause, "Unable to create project. Check your list before trying again."));
      refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="workspace-width page">
      <h1>Projects Dashboard</h1>
      <div className="workspace-grid">
        <section aria-labelledby="projects-heading">
          <h2 ref={listHeading} tabIndex={-1} className="section-title" id="projects-heading">Your projects</h2>
          {projects.state === "loading" && <p role="status">Loading projects…</p>}
          {projects.state === "error" && <div className="surface inset"><p role="alert">{projects.message}</p><button onClick={refresh}>Retry</button></div>}
          {!!projects.data?.length && (
            <ul className="card-list">{projects.data.map(project => <ProjectCard key={project.id} project={project} refresh={refresh} onDeleted={onDeleted} />)}</ul>
          )}
          {projects.state === "ready" && projects.data.length === 0 && (
            <div className="surface empty"><span aria-hidden="true" className="folder-icon" /><p>No projects yet.</p></div>
          )}
        </section>
        <section className="surface inset" aria-labelledby="new-project">
          <h2 className="section-title" id="new-project">New project</h2>
          <form className="form-stack" onSubmit={create}>
            <label>Project name<input readOnly={busy} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Research journal" /></label>
            <label>Description (optional)<textarea readOnly={busy} rows={3} value={description} onChange={e => setDescription(e.target.value)} /></label>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy || projects.state !== "ready"}>{busy ? "Creating…" : "Create project"}</button>
          </form>
        </section>
      </div>
    </main>
  );
}

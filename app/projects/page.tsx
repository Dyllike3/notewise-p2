"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import type { Project } from "../../src/types/api";
import { workspaceClient } from "../../src/api/workspace-client";
import { listProjects, errorMessage, useWorkspaceData } from "../../src/components/workspace-data";
import { projectFieldError } from "../../src/workspace-fields";

function ProjectCard({ project, refresh }: { project: Project; refresh: () => void }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(project.name);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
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
      refresh();
    } catch (cause) {
      dialog.current?.close();
      setError(errorMessage(cause, "Unable to delete project. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="surface project-card">
      <h3><Link className="project-title" href={`/projects/${project.id}`}>{project.name}</Link></h3>
      {project.description && <p className="muted whitespace-pre-wrap">{project.description}</p>}
      {renaming ? (
        <form onSubmit={rename} className="form-stack">
          <label>New project name<input autoFocus value={name} onChange={e => setName(e.target.value)} /></label>
          <div className="actions">
            <button className="primary" disabled={busy}>Save name</button>
            <button type="button" disabled={busy} onClick={() => { setRenaming(false); setError(""); }}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="actions">
          <button onClick={() => { setName(project.name); setError(""); setRenaming(true); }}>Rename</button>
          <button onClick={() => dialog.current?.showModal()}>Delete project</button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <dialog ref={dialog} role="alertdialog" aria-labelledby={`delete-${project.id}`} aria-describedby={`consequence-${project.id}`}>
        <h2 id={`delete-${project.id}`}>Delete {project.name}?</h2>
        <p id={`consequence-${project.id}`}>This removes the project, its captures and its records from this tab.</p>
        <div className="actions">
          <button autoFocus disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="danger" disabled={busy} onClick={remove}>Delete project</button>
        </div>
      </dialog>
    </li>
  );
}

export default function ProjectsDashboard() {
  const [revision, setRevision] = useState(0);
  const projects = useWorkspaceData(listProjects, revision);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = () => setRevision(value => value + 1);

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
          <h2 className="section-title" id="projects-heading">Your projects</h2>
          {projects.state === "loading" && <p role="status">Loading projects…</p>}
          {projects.state === "error" && <div className="surface inset"><p role="alert">{projects.message}</p><button onClick={refresh}>Retry</button></div>}
          {projects.state === "ready" && (projects.data.length ? (
            <ul className="card-list">{projects.data.map(project => <ProjectCard key={project.id} project={project} refresh={refresh} />)}</ul>
          ) : (
            <div className="surface empty"><span aria-hidden="true" className="folder-icon" /><p>No projects yet.</p></div>
          ))}
        </section>
        <section className="surface inset" aria-labelledby="new-project">
          <h2 className="section-title" id="new-project">New project</h2>
          <form className="form-stack" onSubmit={create}>
            <label>Project name<input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Research journal" /></label>
            <label>Description (optional)<textarea rows={3} value={description} onChange={e => setDescription(e.target.value)} /></label>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy || projects.state !== "ready"}>{busy ? "Creating…" : "Create project"}</button>
          </form>
        </section>
      </div>
    </main>
  );
}

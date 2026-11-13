import type { Project } from "../types/api";
import { ProjectError } from "./http";

export const fields = "id,name,description,created_at,updated_at";

type Row = { id: string; name: string; description: string | null; created_at: string; updated_at: string };

// Date.toISOString() truncates microseconds, which would skip rows across a page boundary.
export function utc(value: string) {
  const micros = value.match(/\.(\d{1,6})/)?.[1] ?? "";
  return new Date(value).toISOString().replace(/\.\d{3}Z$/, "." + micros.padEnd(6, "0") + "Z");
}

export function projectFromRow(row: Row): Project {
  return { id: row.id, name: row.name, description: row.description, createdAt: utc(row.created_at), updatedAt: utc(row.updated_at) };
}

export function requireRow<T>(row: T | null) {
  if (!row) throw new ProjectError(404, "notFound", "Resource not found.");
  return row;
}

import type { HintMode, RecordType } from "./types/api";

export const hintLabels: Record<HintMode, string> = {
  auto: "Auto Detect", prefer: "Preferred Type", locked: "Locked Type",
};
export const typeLabels: Record<RecordType, string> = {
  idea: "Idea", question: "Open Question", decision: "Decision",
  task: "Task", reference: "Reference", unsorted: "Unsorted",
};

export function projectFieldError(field: "name" | "description", value: string) {
  const length = [...value.trim()].length;
  const limit = field === "name" ? 120 : 1000;
  if (length >= 1 && length <= limit) return null;
  return `${field === "name" ? "Project name" : "Description"} must contain 1–${limit} characters.`;
}

import "server-only";
import { ProjectError } from "../projects/http";
import type { Capture, SuggestedRecord } from "../types/api";
import { typeLabels } from "../workspace-fields";

export type Proposal = Omit<SuggestedRecord, "id" | "captureId">;
const types = Object.keys(typeLabels);
const keys = ["type", "topic", "title", "body", "sourceExcerpt", "reason"];
export const schema = { type: "object", additionalProperties: false, required: ["suggestions"], properties: {
  suggestions: { type: "array", items: { type: "object", additionalProperties: false, required: keys, properties: {
    type: { type: "string", enum: types }, topic: { type: ["string", "null"] }, title: { type: "string" },
    body: { type: "string" }, sourceExcerpt: { type: "string" }, reason: { type: "string" },
  } } },
} };

export function badOutput(): never {
  throw new ProjectError(502, "invalidAiOutput", "Organization returned unsupported suggestions. Your capture is saved.");
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, max: number): value is string {
  return typeof value === "string" && !!value.trim() && value.isWellFormed() && !value.includes("\0") && [...value].length <= max;
}

export function classified(type: string, body: string, source: string) {
  if (!["decision", "task", "question"].includes(type)) return true;
  // Only classify one complete statement as an action/decision/question. A
  // clipped quote can remove "never" or borrow a cue from a different sentence.
  const statement = body.trim();
  if (!source.split(/(?<=[.!?])\s+|[\r\n]+/u).some(s => s.trim() === statement)) return false;
  if (type === "question") return /\?\s*$/.test(statement);
  if (/\b(maybe|might|perhaps|could|not|never|nobody|no one|if|undecided)\b|n['’]t\b/i.test(statement)) return false;
  if (type === "decision") return /\b(decided|agreed|resolved|we chose)\b|\bdecision\s*:/i.test(statement);
  return /\b(todo|to-do|task|must|need(?:s)? to|assigned to|action item)\b/i.test(statement);
}

export function validateSuggestions(value: unknown, capture: Capture): Proposal[] {
  if (!object(value) || Object.keys(value).length !== 1 || !Array.isArray(value.suggestions) ||
    value.suggestions.length > 6 || (capture.hintMode === "locked" && value.suggestions.length !== 1)) badOutput();
  return value.suggestions.map((p: unknown) => {
    if (!object(p) || Object.keys(p).length !== keys.length || !keys.every(k => Object.hasOwn(p,k))) badOutput();
    const { type, topic, title, body, sourceExcerpt, reason } = p;
    if (typeof type !== "string" || !Object.hasOwn(typeLabels,type) || !text(title,160) || !text(body,5000) ||
      !text(sourceExcerpt,5000) || !text(reason,500) || (topic !== null && !text(topic,120))) badOutput();
    if (!capture.rawText.includes(sourceExcerpt) || !sourceExcerpt.includes(body) ||
      !sourceExcerpt.toLowerCase().includes(title.trim().toLowerCase()) ||
      (topic !== null && !capture.rawText.toLowerCase().includes(topic.trim().toLowerCase()))) badOutput();
    if (capture.hintMode === "locked") {
      if (type !== capture.typeHint || sourceExcerpt !== capture.rawText || body !== capture.rawText) badOutput();
    } else if (!classified(type, body, capture.rawText)) badOutput();
    return { type: type as Proposal["type"], topic: topic?.trim() ?? null, title: title.trim(), body, sourceExcerpt, reason: reason.trim() };
  });
}

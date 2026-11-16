export const projectId = "00000000-0000-4000-8000-000000000001";
export const captureId = "00000000-0000-4000-8000-000000000002";
export const ownerId = "00000000-0000-4000-8000-000000000003";
export const rawText = "  Keep original captures when organizing project notes.\n  Accepted records can be grouped by Type or Topic.  ";
const topicA = "00000000-0000-4000-8000-000000000010";
const topicB = "00000000-0000-4000-8000-000000000011";
export const catalog = { version: 2, maxActive: 4, topics: [
  { id: topicA, projectId, name: "Architecture", version: 1 },
  { id: topicB, projectId, name: "Research", version: 1 },
] };
export const records = Array.from({ length: 27 }, (_, i) => ({
  id: `00000000-0000-4000-8000-${String(i + 100).padStart(12, "0")}`,
  projectId, captureId: i === 0 ? captureId : null, sourceExcerpt: i === 0 ? rawText : null,
  title: i === 0 ? "Evidence stays connected" : `Research note ${i + 1}`,
  body: i === 0 ? "The original capture remains available after a record is accepted." :
    `Keep source ${i + 1} available when evaluating the workspace architecture.`,
  type: "reference", typeLocked: false, taskDone: false, version: 1,
  topicId: i % 3 === 2 ? null : i % 3 === 0 ? topicA : topicB,
  topic: i % 3 === 2 ? "Historical label" : i % 3 === 0 ? "Architecture" : "Research",
  createdAt: `2026-11-13T12:00:${String(59 - i).padStart(2, "0")}.000000Z`,
  updatedAt: "2026-11-13T12:01:00.000000Z",
}));

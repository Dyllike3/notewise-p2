export const projectId = "00000000-0000-4000-8000-000000000001";
export const firstCaptureId = "00000000-0000-4000-8000-000000000010";
export const secondCaptureId = "00000000-0000-4000-8000-000000000011";
export const contextId = "00000000-0000-4000-8000-000000000012";
export const captures = [
  { id: firstCaptureId, projectId, rawText: "Maybe use PostgreSQL.", hintMode: "auto", typeHint: null, createdAt: "2026-11-13T12:00:00.000000Z" },
  { id: secondCaptureId, projectId, rawText: "Recoverable provider outage.", hintMode: "auto", typeHint: null, createdAt: "2026-11-13T12:00:01.000000Z" },
];
export const contextRecord = { id: contextId, projectId, captureId: null, sourceExcerpt: null,
  title: "Context-only reference", body: "PostgreSQL supports transactions.", type: "reference", topic: null,
  topicId: null, typeLocked: false, taskDone: false, version: 1,
  createdAt: "2026-11-13T12:00:02.000000Z", updatedAt: "2026-11-13T12:00:02.000000Z" };

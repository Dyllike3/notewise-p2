// @vitest-environment node
import { expect, it, vi } from "vitest";
import { groundedClaims, type SummarySource } from "../../src/ai/summary";
vi.mock("server-only", () => ({}));

function record(text: string, type: SummarySource["type"]): SummarySource {
  const id = crypto.randomUUID();
  return {source: {kind: "record", id}, recordVersion: 3, text, type, lineage: "record:" + id};
}
function theme(subject: string, ...citations: [number, string][]) {
  return {subject, citations: citations.map(([index, excerpt]) => ({index, excerpt}))};
}

it("preserves a tentative idea and the actual open question in a cross-source synthesis", () => {
  const a = record("Maybe use PostgreSQL.", "idea"), b = record("Will PostgreSQL fit our memory limit?", "question");
  const [claim] = groundedClaims({themes:[theme("PostgreSQL", [0,a.text], [1,b.text])]}, [a,b]);
  expect(claim.text).toContain("Maybe use PostgreSQL.");
  expect(claim.text).toContain("Will PostgreSQL fit our memory limit?");
  expect(claim.text).not.toMatch(/decided|a Decision/);
  expect(claim.evidence).toEqual([a,b].map(s => ({source:s.source, recordVersion:3, excerpt:s.text})));
});

it("supports distinct salient findings when their citations collectively establish two lineages", () => {
  const a = record("The release is Friday.", "reference"), b = record("Test the backup.", "task");
  const output = {themes: [theme("release", [0,a.text]),theme("backup", [1,b.text])]};
  expect(groundedClaims(output, [a,b])).toHaveLength(2);
  expect(groundedClaims(output, [a,{...b,lineage:a.lineage}])).toEqual([]);
});

it("rejects a subject that reverses meaning by cutting a word in half", () => {
  const a = record("Unapproved budget.", "reference"), b = record("Unapproved design.", "reference");
  expect(() => groundedClaims({themes:[theme("approved", [0,a.text], [1,b.text])]}, [a,b])).toThrow();
});
it("rejects fabricated, redirected and qualifier-stripped citations", () => {
  const a = record("We have not approved the budget.", "reference"), b = record("Who will review the budget?", "question");
  for (const citation of [[0,"approved the budget."],[0,"We approved the budget."],[2,b.text]] as [number,string][]) {
    expect(() => groundedClaims({themes:[theme("budget", citation, [1,b.text])]}, [a,b])).toThrow();
  }
});

// Deterministic loopback boundary for the real Next.js pages/HTTP handlers.
// It is not PostgreSQL or a production runtime mode. Each session is isolated.
import { createServer } from "node:http";
import { generateKeyPairSync, randomUUID, sign, verify } from "node:crypto";
import { captures, contextRecord, projectId } from "./runs-browser-data.mjs";

const keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
const kid = randomUUID();
const jwk = { ...keys.publicKey.export({ format: "jwk" }), kid, alg: "ES256", use: "sig" };
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const states = new Map();
let activeOwner;
function session() {
  const owner = randomUUID(), exp = Math.floor(Date.now() / 1000) + 3600;
  const token = encode({ alg: "ES256", typ: "JWT", kid }) + "." + encode({ sub: owner, exp, aud: "authenticated", role: "authenticated" });
  const signature = sign("sha256", Buffer.from(token), { key: keys.privateKey, dsaEncoding: "ieee-p1363" });
  states.set(owner, { runs: new Map(), processed: new Set(), providerCalls: 0, startWrites: 0, outageSeen: false, calls: [] });
  return { owner, cookie: { name: "sb-127-auth-token", value: "base64-" + encode({
    access_token: token + "." + signature.toString("base64url"), expires_at: exp, expires_in: 3600,
    refresh_token: randomUUID(), token_type: "bearer", user: { id: owner, aud: "authenticated", role: "authenticated" },
  }) } };
}
function owner(request) {
  try {
    const token = request.headers.authorization.slice(7).split(".");
    if (!verify("sha256", Buffer.from(token.slice(0, 2).join(".")), { key: keys.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(token[2], "base64url"))) return null;
    return JSON.parse(Buffer.from(token[1], "base64url")).sub;
  } catch { return null; }
}
function wire(run) { return structuredClone(run.data); }
const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1:3193");
  const send = (data, status = 200) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(data)); };
  if (url.pathname === "/health") return send({ ok: true });
  if (url.pathname === "/session") return send(session());
  if (url.pathname === "/stats") {
    const state = states.get(url.searchParams.get("owner"));
    return send(state ? { providerCalls: state.providerCalls, startWrites: state.startWrites, calls: state.calls } : null);
  }
  if (url.pathname === "/auth/v1/.well-known/jwks.json") return send({ keys: [jwk] });
  let raw = ""; for await (const chunk of request) raw += chunk;
  const input = raw ? JSON.parse(raw) : {};
  if (url.pathname === "/v1/chat/completions") {
    const messages = JSON.parse(input.messages[1].content);
    const state = states.get(activeOwner);
    if (!state || state.activeText !== messages.rawText) return send({}, 500);
    state.providerCalls++;
    if (messages.rawText === captures[1].rawText && !state.outageSeen) { state.outageSeen = true; return send({}, 503); }
    const suggestions = messages.rawText === captures[0].rawText ? [{ type: "idea", topic: null,
      title: "PostgreSQL", body: captures[0].rawText, sourceExcerpt: captures[0].rawText, reason: "Tentative wording." }] : [];
    return send({ choices: [{ message: { content: JSON.stringify({ suggestions }) } }] });
  }
  const actor = owner(request), state = states.get(actor);
  if (!state) return send({ code: "PT404", message: "Resource not found." }, 404);
  const name = url.pathname.split("/").at(-1);
  state.calls.push(name);
  if (name === "projects") return send(url.searchParams.get("id") === "eq." + projectId ? { id: projectId } : null);
  if (name === "captures") return send(captures.map(capture => ({ id: capture.id, project_id: projectId,
    raw_text: capture.rawText, hint_mode: capture.hintMode, type_hint: null, created_at: capture.createdAt })));
  if (name === "find_reviewed_records") return send([contextRecord]);
  if (name === "reserve_ai_call") return send(true);
  if (input.p_project !== projectId) return send({ code: "PT404", message: "Resource not found." }, 404);
  if (name === "start_organization_run") {
    const prior = [...state.runs.values()].find(run => run.startKey === input.p_key);
    if (prior) return send(prior.startResult);
    const scope = input.p_input.scope;
    const refs = scope.mode === "selected" ? scope.targets : [
      ...captures.filter(capture => scope.mode !== "new" || !state.processed.has(capture.id)).map(capture => ({ kind: "capture", id: capture.id })),
      ...(scope.mode === "all" ? [{ kind: "record", id: contextRecord.id }] : []),
    ];
    const data = { id: randomUUID(), projectId, mode: scope.mode, includeRecordContext: input.p_input.includeRecordContext,
      createdAt: new Date().toISOString(), version: 1, generation: refs.length ? "queued" : "finished",
      totalTargets: refs.length, completedTargets: 0, pendingProposals: 0, lastError: null };
    const run = { data, targets: refs.map(ref => ({ ref, baseVersion: ref.kind === "record" ? 1 : null, outcome: "pending" })),
      proposals: [], receipts: new Map(), startKey: input.p_key, startResult: structuredClone(data) };
    state.runs.set(data.id, run); state.startWrites++; return send(wire(run));
  }
  if (name === "read_organization_runs") {
    if (input.p_collection === "runs") return send([...state.runs.values()].reverse().map(wire));
    const run = state.runs.get(input.p_run);
    if (!run) return send({ code: "PT404", message: "Resource not found." }, 404);
    return send(input.p_collection === "detail" ? wire(run) : input.p_collection === "targets" ?
      run.targets.map((target, i) => ({ ...target, ordinal: i + 1 })) : run.proposals);
  }
  const run = state.runs.get(input.p_run);
  if (!run) return send({ code: "PT404", message: "Resource not found." }, 404);
  if (name === "claim_run_checkpoint") {
    if (run.receipts.has(input.p_key)) return send({ result: run.receipts.get(input.p_key) });
    if (input.p_expected !== run.data.version) return send({ code: "PT409", message: "staleVersion" }, 409);
    run.key = input.p_key; run.lease = randomUUID(); run.data.version++; run.data.generation = "running"; run.data.lastError = null;
    const ref = run.targets[run.data.completedTargets].ref;
    const target = ref.kind === "capture" ? { ...captures.find(capture => capture.id === ref.id), kind: "capture" } : { ...contextRecord, kind: "record" };
    activeOwner = actor;
    state.activeText = ref.kind === "capture" ? target.rawText : target.body;
    return send({ lease: run.lease, generate: true, target, topics: [], context: [] });
  }
  if (name === "finish_run_checkpoint") {
    run.data.version++;
    if (input.p_error) { run.data.generation = "failed"; run.data.lastError = input.p_error; return send(wire(run)); }
    const target = run.targets[run.data.completedTargets]; target.outcome = input.p_items.length ? "proposed" : "empty";
    if (target.ref.kind === "capture") state.processed.add(target.ref.id);
    for (const item of input.p_items) run.proposals.push({ id: randomUUID(), projectId, captureId: target.ref.id,
      kind: "create", createdAt: new Date().toISOString(), version: 1, catalogVersion: 1, status: "pending", typeLocked: false,
      reason: item.reason, after: { title: item.title, body: item.body, type: item.type, topic: { kind: "unassigned" } },
      evidence: [{ source: target.ref, recordVersion: null, excerpt: item.sourceExcerpt }] });
    run.data.completedTargets++; run.data.pendingProposals = run.proposals.length;
    run.data.generation = run.data.completedTargets === run.data.totalTargets ? "finished" : "running";
    // Real publication also mirrors a newer historical single-Capture run.
    // Preserve that ordering so reload must use its linked run, not index zero.
    if (target.ref.kind === "capture" && !state.runs.has(target.ref.id)) state.runs.set(target.ref.id, {
      data: { ...wire(run), id: target.ref.id, mode: "selected", createdAt: new Date().toISOString(),
        generation: "finished", totalTargets: 1, completedTargets: 1, pendingProposals: input.p_items.length },
      targets: [structuredClone(target)], proposals: run.proposals.filter(item => item.captureId === target.ref.id), receipts: new Map(),
    });
    run.receipts.set(run.key, wire(run)); return send(wire(run));
  }
  return send({ code: "unexpectedFixtureRequest", message: "Unsupported fixture operation." }, 500);
});
server.listen(3193, "127.0.0.1");
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.close());

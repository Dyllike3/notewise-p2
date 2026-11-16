// A loopback-only Chat Completions fixture. No external requests or credentials.
import { createServer } from "node:http";

const transientFailures = new Set();

createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") { res.writeHead(200).end(); return; }
  if (req.method !== "POST" || req.url !== "/v1/chat/completions") { res.writeHead(404).end(); return; }
  try {
    let json = "";
    for await (const chunk of req) json += chunk;
    const { messages, response_format } = JSON.parse(json);
    if (response_format?.json_schema?.name === "record_reevaluation") {
      const {records}=JSON.parse(messages[1].content);
      const index=records.findIndex((s,i)=>i>0 && s.topic==="Distributed systems" && s.body==="Vector clocks order events.");
      const change=records[0].body==="Vector clocks track events." && index>0 ? {
        type:null,topic:"Distributed systems",subject:"Vector clocks",citations:[{index:0,excerpt:records[0].body},{index,excerpt:records[index].body}],
      } : null;
      res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({choices:[{message:{content:JSON.stringify({change})}}]}));
      return;
    }
    if (response_format?.json_schema?.name === "project_summary") {
      const sources = JSON.parse(messages[1].content);
      const citations = sources.filter(s => s.text.includes("PostgreSQL")).slice(0, 2)
        .map(s => ({index: s.index, excerpt: s.text}));
      const themes = citations.length === 2 ? [{subject: "PostgreSQL", citations}] : [];
      res.writeHead(200, {"Content-Type":"application/json"}).end(JSON.stringify({
        choices: [{message: {content: JSON.stringify({themes})}}],
      }));
      return;
    }
    const { rawText } = JSON.parse(messages[1].content);
    if (rawText === "Provider outage fixture") { res.writeHead(503).end(); return; }
    if (rawText.startsWith("Recoverable outage fixture ") && !transientFailures.has(rawText)) {
      transientFailures.add(rawText); res.writeHead(503).end(); return;
    }
    const suggestions = ["Maybe use PostgreSQL.", "Maybe use PostgreSQL. A second note."].includes(rawText.trim()) ? [{
      type: "idea", topic: null, title: "PostgreSQL", body: rawText.trim(),
      sourceExcerpt: rawText.trim(), reason: "Tentative wording.",
    }] : [];
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ suggestions }) } }],
    }));
  } catch { res.writeHead(400).end(); }
}).listen(3288, "127.0.0.1");

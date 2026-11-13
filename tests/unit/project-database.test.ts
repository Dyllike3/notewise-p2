// @vitest-environment node
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("applies the migrations to an empty database and enforces workspace ownership", async () => {
  const db = new PGlite();
  try {
    // Supply only the Supabase-managed roles and identity function. CI also
    // runs the same SQL assertions against its actual disposable Supabase DB.
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated;
    `);
    const dir = path.join(process.cwd(), "supabase/migrations");
    const files = await readdir(dir).catch((err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return [];
      throw err;
    });
    for (const file of files.filter(n => n.endsWith(".sql")).sort()) {
      await db.exec(await readFile(path.join(dir, file), "utf8"));
    }
    for (const suite of ["ownership", "captures", "review", "topics", "runs", "summary", "reevaluation"]) {
      await expect(db.exec(await readFile("tests/database/" + suite + ".sql", "utf8"))).resolves.toBeDefined();
    }
  } finally {
    await db.close();
  }
}, 30000);

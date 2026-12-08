import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const target = new URL("../src/lib/supabase/database.types.ts", import.meta.url);
const generated = spawnSync("npm", ["exec", "--yes", "--package=supabase@3.5.0", "--", "supabase", "gen", "types", "--schema", "public"], {
  shell: process.platform === "win32",
  encoding: "utf8",
});
if (generated.status !== 0 || !generated.stdout.trimStart().startsWith("export type Json")) {
  process.stderr.write(generated.stderr || "Could not generate types from local Supabase. Run supabase start first.\n");
  process.exit(1);
}

const normalize = (source) => source.replaceAll("\r\n", "\n").replace(/[ \t]+$/gm, "").trim() + "\n";
const types = normalize(generated.stdout);
if (process.argv.includes("--check")) {
  if (normalize(readFileSync(target, "utf8")) !== types) {
    process.stderr.write("Supabase types are out of date. Run npm run db:types after applying local migrations.\n");
    process.exitCode = 1;
  }
} else {
  writeFileSync(target, types);
}

#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILES = path.join(ROOT, "files");
const OUT = path.join(ROOT, "content", "documents.json");

const SKIP = /(master_letter|demand_letter|settlement_terms|what_happens_next|what_this_costs_you|letter_to_all)/i;

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith(".")) continue;
    if (name === "README.md" || name === ".gitkeep") continue;
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) walk(full, acc);
    else if (SKIP.test(name)) continue;
    else {
      const rel = path.relative(FILES, full).split(path.sep).join("/");
      const parts = rel.split("/");
      acc.push({
        path: rel,
        href: "files/" + rel,
        section: parts[0] || "",
        type: parts[1] || "other",
        filename: name,
        label: labelFromName(name),
        bytes: st.size
      });
    }
  }
  return acc;
}

function labelFromName(name) {
  return name
    .replace(/\.pdf$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const docs = walk(FILES).sort((a, b) => a.path.localeCompare(b.path));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ generated: new Date().toISOString(), docs }, null, 2));
console.log(`Indexed ${docs.length} files → content/documents.json`);

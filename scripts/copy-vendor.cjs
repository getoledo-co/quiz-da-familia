#!/usr/bin/env node
/* Copia a build UMD do @supabase/supabase-js para docs/vendor/supabase.js. */

const fs = require("node:fs");
const path = require("node:path");

const origem = path.resolve(
  __dirname,
  "..",
  "node_modules",
  "@supabase",
  "supabase-js",
  "dist",
  "umd",
  "supabase.js"
);
const destinoDir = path.resolve(__dirname, "..", "docs", "vendor");
const destino = path.join(destinoDir, "supabase.js");

if (!fs.existsSync(origem)) {
  console.error("Não encontrei a build UMD. Rode npm install primeiro.");
  process.exit(1);
}

fs.mkdirSync(destinoDir, { recursive: true });
fs.copyFileSync(origem, destino);
console.log("Copiado para docs/vendor/supabase.js");

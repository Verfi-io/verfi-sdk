import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "dist");
fs.rmSync(dist, { recursive: true, force: true });

const tsc = path.join(root, "node_modules", ".bin", "tsc");
execFileSync(tsc, ["-p", path.join(root, "tsconfig.esm.json")], { stdio: "inherit" });
execFileSync(tsc, ["-p", path.join(root, "tsconfig.cjs.json")], { stdio: "inherit" });

// Rename CJS outputs to .cjs and rewrite relative require("./x.js") -> require("./x.cjs")
const cjsDir = path.join(dist, "cjs");
for (const entry of fs.readdirSync(cjsDir)) {
  if (!entry.endsWith(".js")) continue;
  const full = path.join(cjsDir, entry);
  const content = fs.readFileSync(full, "utf8").replace(/require\("(\.[^"]+)\.js"\)/g, 'require("$1.cjs")');
  fs.writeFileSync(full.replace(/\.js$/, ".cjs"), content);
  fs.unlinkSync(full);
}
console.log("Built @verfi/sdk (ESM, CJS, types)");

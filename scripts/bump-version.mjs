// npm run bump moves 0.1.0-beta.N (or -alpha.N) to N+1 across package.json and package-lock.json.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const files = ["package.json", "package-lock.json"].filter((file) => existsSync(file));
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const match = /^(\d+\.\d+\.\d+)-([a-z]+)\.(\d+)$/.exec(pkg.version);
const next = match ? `${match[1]}-${match[2]}.${Number(match[3]) + 1}` : `${pkg.version.replace(/-.*$/, "")}-beta.1`;
for (const file of files) {
  const json = JSON.parse(readFileSync(file, "utf8"));
  json.version = next;
  if (json.packages?.[""]) json.packages[""].version = next;
  writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
}
console.log(next);

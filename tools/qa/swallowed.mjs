// finds code that was swallowed by a line comment: comment text after which statements follow, in files changed tonight
import { readFileSync } from 'node:fs'; import { execSync } from 'node:child_process';
const files = execSync("find src tools -name '*.js' -o -name '*.mjs' | grep -v '/\\._'", { encoding: 'utf8' }).trim().split('\n'); let n = 0;
for (const f of files) { const L = readFileSync(f, 'utf8').split('\n'); L.forEach((l, i) => { let q = null, k = -1; for (let j = 0; j < l.length; j++) { const c = l[j]; if (q) { if (c === '\\') j++; else if (c === q) q = null; } else if (c === "'" || c === '"' || c === '`') q = c; else if (c === '/' && l[j + 1] === '/' && l[j - 1] !== ':' && l[j - 1] !== '\\') { k = j; break; } }
  if (k < 0) return; const c = l.slice(k + 2), code = l.slice(0, k).trim(); if (/[;)}]\s*$/.test(c) && /(\w+\.\w+\(|= |=> |const |let |return |\bif ?\()/.test(c) && c.length > 25 && /[;]/.test(c)) { n++; console.log(`${f}:${i + 1} [code before: ${code.length ? 'yes' : 'no'}] ${c.slice(0, 170)}`); } }); }
console.log(n, 'suspicious comments in', files.length, 'files');

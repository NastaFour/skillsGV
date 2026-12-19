#!/usr/bin/env node
// Portable preset verifier: YAML structure check + strict safe !!js expression evaluation.
// No hardcoded paths. Zero eval / new Function execution. Usage:
//   node verify.mjs [path/to/agent.cordis.yml]
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const here = dirname(__filename);
const pkgRoot = here; // verify.mjs lives at the package root

function stripOuterQuotes(s) {
  const trimmed = String(s).trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    const quote = trimmed[0];
    const inner = trimmed.slice(1, -1);
    return quote === '"' ? inner.replace(/\\"/g, '"').replace(/\\\\/g, '\\') : inner.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
  }
  return trimmed;
}

function splitTopLevelOperator(expr, op) {
  let quote = null;
  let depth = 0;
  for (let i = 0; i <= expr.length - op.length; i++) {
    const ch = expr[i];
    if (quote) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') {
      depth++;
      continue;
    }
    if (ch === ')' || ch === ']' || ch === '}') {
      depth--;
      continue;
    }
    if (depth === 0 && expr.slice(i, i + op.length) === op) {
      return [expr.slice(0, i).trim(), expr.slice(i + op.length).trim()];
    }
  }
  return null;
}

function parseLiteral(expr) {
  if (expr === 'true') return { ok: true, value: true };
  if (expr === 'false') return { ok: true, value: false };
  if (expr === 'null') return { ok: true, value: null };
  if (/^-?\d+(?:\.\d+)?$/.test(expr)) return { ok: true, value: Number(expr) };
  if (
    (expr.startsWith("'") && expr.endsWith("'")) ||
    (expr.startsWith('"') && expr.endsWith('"'))
  ) {
    // Ensure quotes close at end (no extra operators outside)
    let quote = expr[0];
    let closedAt = -1;
    for (let i = 1; i < expr.length; i++) {
      if (expr[i] === '\\') {
        i++;
        continue;
      }
      if (expr[i] === quote) {
        closedAt = i;
        break;
      }
    }
    if (closedAt === expr.length - 1) {
      return { ok: true, value: stripOuterQuotes(expr) };
    }
  }
  if (expr.startsWith('[') && expr.endsWith(']')) {
    const inner = expr.slice(1, -1).trim();
    if (!inner) return { ok: true, value: [] };
    const items = [];
    let current = '';
    let quote = null;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (quote) {
        current += ch;
        if (ch === '\\' && i + 1 < inner.length) {
          current += inner[++i];
          continue;
        }
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'") {
          quote = ch;
          current += ch;
        } else if (ch === ',') {
          const parsed = parseLiteral(current.trim());
          if (!parsed.ok) return { ok: false };
          items.push(parsed.value);
          current = '';
        } else {
          current += ch;
        }
      }
    }
    if (current.trim()) {
      const parsed = parseLiteral(current.trim());
      if (!parsed.ok) return { ok: false };
      items.push(parsed.value);
    }
    return { ok: true, value: items };
  }
  return { ok: false };
}

function evalExpr(expr, runtime = process) {
  const trimmed = expr.trim();

  // Bounded IIFE wrapper used for JSON env array parsing:
  // (() => { try { return JSON.parse(A); } catch { return B; } })()
  const tryMatch = trimmed.match(
    /^\(\(\)\s*=>\s*\{\s*try\s*\{\s*return\s+JSON\.parse\((.+)\);\s*\}\s*catch\s*\{\s*return\s+(.+);\s*\}\s*\}\)\(\)$/
  );
  if (tryMatch) {
    try {
      const arg = evalExpr(tryMatch[1], runtime);
      return JSON.parse(String(arg));
    } catch {
      return evalExpr(tryMatch[2], runtime);
    }
  }

  for (const op of ['||', '??']) {
    const split = splitTopLevelOperator(trimmed, op);
    if (split) {
      const left = evalExpr(split[0], runtime);
      if (op === '||') return left || evalExpr(split[1], runtime);
      return left ?? evalExpr(split[1], runtime);
    }
  }

  for (const op of ['===', '!==']) {
    const split = splitTopLevelOperator(trimmed, op);
    if (split) {
      const left = evalExpr(split[0], runtime);
      const right = evalExpr(split[1], runtime);
      return op === '===' ? left === right : left !== right;
    }
  }

  if (trimmed.startsWith('!')) {
    return !evalExpr(trimmed.slice(1), runtime);
  }

  const lit = parseLiteral(trimmed);
  if (lit.ok) return lit.value;

  if (trimmed === 'process.platform') return runtime.platform;
  if (trimmed === 'process.cwd()') return runtime.cwd();

  const envMatch = trimmed.match(/^process\.env\.([A-Z0-9_]+)$/);
  if (envMatch) {
    return runtime.env?.[envMatch[1]];
  }

  const jsonParseMatch = trimmed.match(/^JSON\.parse\((.+)\)$/);
  if (jsonParseMatch) {
    return JSON.parse(String(evalExpr(jsonParseMatch[1], runtime)));
  }

  throw new Error(`Disallowed or unsafe !!js expression: ${trimmed}`);
}

/**
 * Strict, zero-eval safe evaluator for the bounded !!js preset expressions
 * allowed in agent.cordis.yml (process.platform, process.cwd(), process.env.*,
 * unary !, ===, !==, ||, ??, JSON.parse(...), and the bounded try/catch IIFE).
 */
export function evaluateSafePresetExpr(rawExpr, runtime = process) {
  const trimmed = String(rawExpr).trim();
  // Strip outer YAML quote wrapper only when the entire expression is wrapped in quotes
  // (e.g. `"!process.env.FOO"` or `"(() => ... )()"`), never when a bare string literal is passed.
  const unwrapped =
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.slice(1, -1).includes('process.')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.slice(1, -1).includes('process.'))
      ? stripOuterQuotes(trimmed)
      : trimmed;
  return evalExpr(unwrapped, runtime);
}

function loadYaml() {
  const candidates = [
    'js-yaml',
    join(homedir(), '.dsh', 'profiles', 'node_modules', 'js-yaml'),
  ];
  for (const c of candidates) {
    try { return require(c); } catch {}
  }
  return null;
}

const samePath = (a, b) =>
  process.platform === 'win32' ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b);
const isCliEntry = Boolean(process.argv[1] && samePath(resolve(process.argv[1]), resolve(__filename)));

if (isCliEntry) {
  const yaml = loadYaml();
  if (!yaml) {
    console.error('FAIL: js-yaml not found (pnpm add in this package, or a dsh runtime, is required).');
    process.exit(1);
  }

  const file = process.argv[2] || join(pkgRoot, 'preset', 'agent.cordis.yml');
  const metaFile = join(dirname(file), 'preset.yml');
  const src = readFileSync(file, 'utf8');

  // 0) guard: `!!js` immediately followed by a YAML tag indicator is a
  //    "duplication of a tag property" parse error in the real loader.
  const doubleTag = src.match(/!!js\s*[!&*|>%@]/g);
  if (doubleTag) {
    console.error('FAIL: double tag — !!js followed by a tag indicator: ' + doubleTag.join(', '));
    process.exit(1);
  }

  // 1) extract and evaluate every !!js expression with the zero-eval safe evaluator
  const exprs = [];
  const re = /!!js\s+([^\n]+)/g;
  let m;
  while ((m = re.exec(src)) !== null) exprs.push(m[1]);
  console.log('!!js expressions: ' + exprs.length);
  let errors = 0;
  for (const e of exprs) {
    try {
      const v = evaluateSafePresetExpr(e, process);
      console.log('  OK   ' + e + '   => ' + JSON.stringify(v));
    } catch (err) {
      console.error('  BAD  ' + e + '   => ' + err.message);
      errors++;
    }
  }

  // 2) structure check: neutralize !!js then parse with js-yaml
  const neutral = src.replace(/!!js\s+[^\n]+/g, '"__JS__"');
  let doc;
  try { doc = yaml.load(neutral); } catch (err) { console.error('YAML STRUCTURE FAIL: ' + err.message); process.exit(1); }
  if (!Array.isArray(doc)) { console.error('FAIL: not a top-level list'); process.exit(1); }

  console.log('\nrows: ' + doc.length);
  for (const row of doc) {
    if (!row || !row.id || !row.name) { console.error('FAIL: row missing id/name: ' + JSON.stringify(row)); errors++; continue; }
    console.log('  ' + row.id + ' -> ' + row.name);
    if (row.config && Array.isArray(row.config)) {
      row.config.forEach((c) => console.log('      - ' + c.id + ' -> ' + c.name));
    }
  }

  // duplicate id / serverName checks (top-level + nested group rows)
  const ids = new Map();
  const servers = new Map();
  (function walk(rows) {
    for (const row of rows) {
      if (!row || !row.id) continue;
      if (ids.has(row.id)) { console.error('FAIL: duplicate id: ' + row.id); errors++; } else ids.set(row.id, 1);
      if (row.serverName) { if (servers.has(row.serverName)) { console.error('FAIL: duplicate serverName: ' + row.serverName); errors++; } else servers.set(row.serverName, 1); }
      if (row.config && Array.isArray(row.config)) walk(row.config);
    }
  })(doc);

  try { yaml.load(readFileSync(metaFile, 'utf8')); console.log('\npreset.yml: OK'); }
  catch (e) { console.error('preset.yml FAIL: ' + e.message); errors++; }

  console.log(errors === 0 ? '\nRESULT: PASS' : '\nRESULT: FAIL (' + errors + ' errors)');
  process.exit(errors === 0 ? 0 : 1);
}

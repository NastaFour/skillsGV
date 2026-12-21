/**
 * _shared/install-prompt.mjs — Pure, testable TTY prompt wizard for install-skills.mjs.
 *
 * Defaults:
 *   - modelTier: "frontier" (reasoning/flagship models)
 *   - tier: "full" when modelTier === "frontier", "core" when modelTier === "small"
 *
 * Interactive prompts run ONLY when running in an interactive terminal (tty=true),
 * not in CI, and no bypass/scoping flags were provided. Injectable `{ input, output }`
 * streams allow deterministic unit testing without a real PTY.
 */
import { createInterface } from "node:readline/promises";

const MODEL_MAP = new Map([
  ["1", "frontier"],
  ["frontier", "frontier"],
  ["2", "small"],
  ["small", "small"],
]);

const TIER_MAP = new Map([
  ["1", "full"],
  ["full", "full"],
  ["2", "extended"],
  ["extended", "extended"],
  ["3", "core"],
  ["core", "core"],
]);

function isAbortError(err) {
  if (!err) return false;
  return (
    err.name === "AbortError" ||
    err.code === "ABORT_ERR" ||
    err.code === "ERR_USE_AFTER_CLOSE" ||
    /closed/i.test(String(err.message || ""))
  );
}

/**
 * Create a buffered line reader around any Readable stream so EOF never hangs
 * and pipelined multi-line inputs ("2\n\n") work reliably across Node versions.
 */
function makeLineReader(rl, output) {
  const queue = [];
  let closed = false;
  let aborted = false;
  let waiting = null;

  rl.on("line", (line) => {
    if (aborted) return;
    if (waiting) {
      const fn = waiting;
      waiting = null;
      fn({ done: false, value: line });
    } else {
      queue.push(line);
    }
  });
  rl.on("close", () => {
    closed = true;
    if (waiting) {
      const fn = waiting;
      waiting = null;
      fn({ aborted, done: true, value: undefined });
    }
  });
  rl.on("SIGINT", () => {
    aborted = true;
    closed = true;
    queue.length = 0;
    if (waiting) {
      const fn = waiting;
      waiting = null;
      fn({ aborted: true, done: true, value: undefined });
    }
  });

  return {
    async ask(promptText) {
      output.write(promptText);
      if (aborted) return { aborted: true, done: true, value: undefined };
      if (queue.length > 0) return { done: false, value: queue.shift() };
      if (closed) return { done: true, value: undefined };
      return new Promise((resolve) => {
        waiting = resolve;
      });
    },
  };
}

/**
 * Resolve `{ tier, modelTier }` either silently (non-TTY / CI / bypassed flags)
 * or interactively for any omitted option.
 *
 * @param {object} params
 * @param {boolean} [params.tty]
 * @param {NodeJS.ProcessEnv} [params.env]
 * @param {object} params.flags
 * @param {string} [params.flags.tier]
 * @param {boolean} [params.flags.tierExplicit]
 * @param {string} [params.flags.modelTier]
 * @param {boolean} [params.flags.modelTierExplicit]
 * @param {boolean} [params.flags.yes]
 * @param {boolean} [params.flags.dryRun]
 * @param {boolean} [params.flags.uninstall]
 * @param {boolean} [params.flags.rollback]
 * @param {boolean} [params.flags.only]
 * @param {boolean} [params.flags.skills]
 * @param {{ input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream }} [params.io]
 */
export async function resolveInstallOptions({
  tty = Boolean(process.stdin.isTTY && process.stdout.isTTY),
  env = process.env,
  flags = {},
  io = {},
} = {}) {
  const baseModelTier = flags.modelTierExplicit && flags.modelTier ? flags.modelTier : (flags.modelTier || "frontier");
  const defaultTierFor = (mt) => (mt === "small" ? "core" : "full");

  const ciRaw = env?.CI;
  const isCi = Boolean(ciRaw) && !/^(?:0|false|no)$/i.test(String(ciRaw).trim());
  const skipInteractive =
    !tty ||
    isCi ||
    Boolean(flags.yes) ||
    Boolean(flags.dryRun) ||
    Boolean(flags.uninstall) ||
    Boolean(flags.rollback) ||
    Boolean(flags.only) ||
    Boolean(flags.skills) ||
    (Boolean(flags.tierExplicit) && Boolean(flags.modelTierExplicit));

  if (skipInteractive) {
    const resolvedModelTier = baseModelTier;
    const resolvedTier = flags.tierExplicit && flags.tier ? flags.tier : defaultTierFor(resolvedModelTier);
    return {
      ok: true,
      prompted: false,
      modelTier: resolvedModelTier,
      tier: resolvedTier,
    };
  }

  const input = io.input || process.stdin;
  const output = io.output || process.stdout;
  const isTerminal = Boolean(input.isTTY);
  // Enable readline echo on real TTYs so typed characters, backspace, and Enter work normally.
  const rl = createInterface({ input, output: isTerminal ? output : undefined, terminal: isTerminal });
  const reader = makeLineReader(rl, output);

  try {
    let resolvedModelTier = baseModelTier;
    if (!flags.modelTierExplicit) {
      let chosen = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const ans = await reader.ask(
          "\nModel tier:\n" +
            "  [1] frontier (default — reasoning/flagship models)\n" +
            "  [2] small (fast/local models; defaults catalog tier to core)\n" +
            "Select [1]: "
        );
        if (ans.aborted || ans.done) {
          return { ok: false, aborted: true, exitCode: 130, error: "Installation cancelled." };
        }
        const raw = String(ans.value ?? "").trim().toLowerCase();
        if (raw === "") {
          chosen = "frontier";
          break;
        }
        const mapped = MODEL_MAP.get(raw);
        if (mapped) {
          chosen = mapped;
          break;
        }
        output.write(`  Invalid choice "${raw}". Enter 1/frontier or 2/small.\n`);
      }
      if (!chosen) {
        return { ok: false, exitCode: 2, error: "Too many invalid model-tier selections." };
      }
      resolvedModelTier = chosen;
    }

    let resolvedTier = flags.tierExplicit && flags.tier ? flags.tier : defaultTierFor(resolvedModelTier);
    if (!flags.tierExplicit) {
      const defTier = defaultTierFor(resolvedModelTier);
      const defNum = defTier === "core" ? "3" : "1";
      let chosen = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const ans = await reader.ask(
          "\nCatalog tier:\n" +
            `  [1] full${defTier === "full" ? " (default)" : ""} — all active entries\n` +
            "  [2] extended — core + dev roles & frameworks\n" +
            `  [3] core${defTier === "core" ? " (default)" : ""} — essential foundation only\n` +
            `Select [${defNum}]: `
        );
        if (ans.aborted || ans.done) {
          return { ok: false, aborted: true, exitCode: 130, error: "Installation cancelled." };
        }
        const raw = String(ans.value ?? "").trim().toLowerCase();
        if (raw === "") {
          chosen = defTier;
          break;
        }
        const mapped = TIER_MAP.get(raw);
        if (mapped) {
          chosen = mapped;
          break;
        }
        output.write(`  Invalid choice "${raw}". Enter 1/full, 2/extended, or 3/core.\n`);
      }
      if (!chosen) {
        return { ok: false, exitCode: 2, error: "Too many invalid catalog-tier selections." };
      }
      resolvedTier = chosen;
    }

    return {
      ok: true,
      prompted: true,
      modelTier: resolvedModelTier,
      tier: resolvedTier,
    };
  } catch (err) {
    if (isAbortError(err)) {
      return { ok: false, aborted: true, exitCode: 130, error: "Installation cancelled." };
    }
    throw err;
  } finally {
    rl.close();
  }
}

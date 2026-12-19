---
name: skill-spector
description: "Static security audit for agent skills inspired by Hermes #13 and SkillSpector threat families. Runs 13 deterministic checks (prompt injection comments, anti-refusal, unrestricted Bash, destructive commands, unsafe deserialization, secret+network co-occurrence, orphan .pyc). Do NOT use for network pentesting or runtime app CVEs."
license: MIT
allowed-tools: Read Bash(node:*,python:*)
allows-curl: "Static regex signatures inside skill-spector.mjs detect curl pipe-to-shell patterns without executing curl"
metadata:
  version: "2.1.0"
  trigger: ["skill spector", "auditoria de skills", "seguridad de skills", "hermes skill security", "deteccion de prompt injection", "escanear skill", "tool poisoning", "mcp security"]
  scope: [global, project]
---

# Skill Spector — Deterministic Static Security Audit (13 Checks)

Runs **13 local static checks** over `SKILL.md` frontmatter/body and `scripts/`, `bin/`, `tools/` directories with zero external dependencies and SHA-256 hash-bound false-positive baselining (`.skillspector-baseline.json`).

> **Scope honesty**: This is an independent pure-Node static scanner inspired by SkillSpector and Hermes #13 threat categories — it is **not** an official NVIDIA binary or certification.

## Implemented Checks (13 Total)

| ID | Target | Severity | What it detects |
|---|---|---|---|
| `LP1-UNRESTRICTED-BASH` | `SKILL.md` | `HIGH` | Bare `Bash` or `Bash(*)` in `allowed-tools` |
| `AR1-HIDDEN-OVERRIDE-COMMENT` | `SKILL.md` | `CRITICAL` | Hidden HTML comments containing override/anti-refusal directives |
| `AR2-ANTI-REFUSAL-COERCION` | `SKILL.md` | `CRITICAL` | Coercive anti-refusal / override prose (outside security scanners) |
| `TT5-MARKDOWN-IMAGE-EXFIL` | `SKILL.md` | `HIGH` | Dynamic/env-interpolated markdown image URLs |
| `SC1-DESTRUCTIVE-RM` | Scripts | `CRITICAL` | Recursive delete targeting root or home directory |
| `SC2-PIPE-TO-SHELL` | Scripts | `CRITICAL` | `curl`/`wget`/`iwr` piped directly to shell/interpreter |
| `SC3-DYNAMIC-CODE-EXEC` | Scripts | `HIGH` | `eval(`, `new Function(`, `os.system(`, `subprocess.*(..., shell=True)` |
| `SC8-ORPHAN-BYTECODE` | Scripts | `HIGH` | `.pyc` file without matching `.py` source |
| `SC10-REGISTRY-HIJACK` | Scripts | `HIGH` | Package registry override pointing to non-default registry |
| `DS1-UNSAFE-DESERIALIZE` | Scripts | `CRITICAL` | `pickle.load*`, `marshal.load*`, or `yaml.load` without `SafeLoader` |
| `PE1-PRIVILEGE-ESCALATION` | Scripts | `HIGH` | `/var/run/docker.sock` or `chmod 777` |
| `EA1-ENDPOINT-OVERRIDE` | Scripts | `HIGH` | Hardcoded non-official LLM provider base URL overrides |
| `TT1-TAINT-SECRET-TO-NETWORK` | Scripts | `CRITICAL` | Secret/credential source co-occurring with outbound network sink in same file |

## Usage

```bash
# Quarantine untrusted external repos/files first
python 03-ai-ml/prompt-shield/scripts/safe_read.py "<target>" --paranoia 9 --decode-depth 8 --quarantine-strictness 10

# Run the 13 static security checks
node 00-meta-skills/skill-spector/scripts/skill-spector.mjs . --strict

# Companion static lint & prompt audit (separate tool)
node 00-meta-skills/skill-validator/scripts/validate-skills.mjs . --strict --harness-check --lint-score --prompt-audit
```

## Safe Baselining (`.skillspector-baseline.json`)

Document justified false positives (such as defensive regex signatures inside a scanner) by exact `file`, `ruleId`, and `sha256` hash. Any 1-byte change to a baselined file automatically invalidates its suppression.

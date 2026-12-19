# skillsGV

[![CI](https://github.com/NastaFour/skillsGV/actions/workflows/ci.yml/badge.svg)](https://github.com/NastaFour/skillsGV/actions)
[![Version](https://img.shields.io/badge/version-4.0.0-blue.svg)](package.json)
[![Specification](https://img.shields.io/badge/spec-agentskills.io-success.svg)](https://agentskills.io/specification)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Package Manager](https://img.shields.io/badge/package%20manager-pnpm%20only-orange.svg)](#comandos-de-desarrollo)
[![Skills Count](https://img.shields.io/badge/skills-261-purple.svg)](SKILLS.md)
[![Process](https://img.shields.io/badge/process-ODD%20(Gentle--AI%205.3.0)-brightgreen.svg)](AGENTS.md)

> **Catálogo portable de skills y harness de verificación determinista para agentes de IA.**
> Instalá solo lo necesario, enrutá skills bajo demanda y priorizá scripts/tests reales sobre prompts inflados.
>
> *English documentation: [`README.md`](README.md).*

---

## Inicio rápido (30 segundos)

Requiere **Node.js 20+** y **pnpm** (scripts `.mjs` puros; Windows, macOS y Linux).

```bash
git clone https://github.com/NastaFour/skillsGV.git
cd skillsGV

# 1. Previsualizar qué se va a instalar (resumen silencioso por defecto)
node install.mjs --target /ruta/a/tu-proyecto --dry-run

# 2. Instalar el tier core en tu proyecto (inyecta kernel always-on + actualiza .gitignore)
node install.mjs --target /ruta/a/tu-proyecto
```

Por defecto, `install.mjs` instala el tier **`core`** (proceso base, testing, seguridad y gates UI/backend) para mantener liviano el contexto. Usá `--tier extended` o `--tier full` para instalar más del catálogo de **261 skills**.

---

## Flags principales del instalador

| Flag | Default | Propósito |
|---|---|---|
| `--target <dir>` | global | Instala en un proyecto, inyecta `skillsGV:kernel` y blinda `.gitignore` |
| `--tier <core\|extended\|full>` | `core` | `core` (~36 entradas base), `extended` (suma roles/frameworks) o `full` (todas las activas) |
| `--model-tier <frontier\|small>` | `frontier` | `frontier` (invariantes concisas + `[Beyond-Baseline]` con evidencia) o `small` (checklists explícitos, `<= 3` skills/turno, piso estricto) |
| `--emit-harness-config` | off | Opt-in: agrega reglas `permissions.deny` destructivas universales en `.claude/settings.local.json` (solo proyecto + `claude-code`) |
| `--tool <id>` | auto-detect | Elegí herramientas puntuales; IDs inválidos devuelven exit `2` y 0 detectadas exit `1` |
| `--symlink` | copy | Crea symlinks/junctions para editar en vivo |
| `--verbose, -v` | off | Muestra detalle archivo por archivo en `--dry-run` |
| `--rollback` / `--uninstall` | — | Revierte la última generación o desinstala solo lo registrado en el manifiesto |

---

## Alcance honesto de evaluaciones

- **Lint estructural (`--lint-score`)**: valida frontmatter YAML, permisos, tamaños y referencias rotas en las **261 skills** (puntaje estático no empírico; no mide desempeño real de un LLM).
- **Seguridad estática (`pnpm spector -- --strict`)**: escáner propio en Node puro con **13 chequeos deterministas** (`LP1`, `AR1`, `AR2`, `TT5`, `SC1–3`, `SC8`, `SC10`, `DS1`, `PE1`, `EA1`, `TT1`) y baseline SHA-256 (**no** es un binario ni certificación oficial de NVIDIA).
- **Prompt audit (`pnpm audit:prompts`)**: detecta rutas locales hardcodeadas, drift de versión Gentle-AI, peso del registro y densidad de imperativos en mayúsculas.
- **Skill Lift (`pnpm eval:lift`)**: en `dry-run` valida solo esquema y discoverability con prompts reales (`Skill Lift: N/A`). El A/B real corre con `--mode live --runner-cmd "<cli>"` en directorios temporales aislados con entorno sanitizado. Ver [`evals/LIMITATIONS.md`](evals/LIMITATIONS.md).

---

## Comandos de desarrollo

Usar siempre **`pnpm`**:

```bash
pnpm check                  # doctor + spector + audit:tier2 + audit:prompts
pnpm test                   # suite completa de tests
pnpm validate:strict -- --harness-check --lint-score --prompt-audit
pnpm eval:lift              # esquema + discoverability sobre prompts reales
pnpm registry:sync          # regenera .atl/skill-registry.md
pnpm build:addon            # sincroniza hacia gentle-ai-dsh/skills/
```

## Licencia

MIT — ver [`LICENSE`](LICENSE).

# skillsGV

[![CI](https://github.com/NastaFour/skillsGV/actions/workflows/ci.yml/badge.svg)](https://github.com/NastaFour/skillsGV/actions)
[![Version](https://img.shields.io/badge/version-4.1.0-blue.svg)](package.json)
[![Specification](https://img.shields.io/badge/spec-agentskills.io-success.svg)](https://agentskills.io/specification)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Package Manager](https://img.shields.io/badge/package%20manager-pnpm%20only-orange.svg)](#comandos-de-desarrollo)
[![Skills Count](https://img.shields.io/badge/skills-261-purple.svg)](SKILLS.md)

> **Catálogo portable de skills y harness de verificación determinista para agentes de IA.**
> Enrutá skills bajo demanda, preguntá solo por decisiones reales y priorizá scripts/tests reales sobre prompts inflados.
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

# 2. Instalar en tu proyecto (en TTY pregunta modelo + tier; Enter elige frontier + full)
node install.mjs --target /ruta/a/tu-proyecto

# Instalación directa no interactiva (scripts y agentes de IA)
node install.mjs --target /ruta/a/tu-proyecto --tier full --model-tier frontier --yes
```

Por defecto, `install.mjs` instala el tier **`full`** con perfil **`frontier`** (dos Enter en terminal interactiva). Si usás `--model-tier small` para modelos livianos/locales, el tier por defecto baja solo a `core`; también podés elegir `--tier extended` o `--tier core`.

---

## Mini-tutorial: lenguaje natural y comandos clave

Hablale normalmente a tu agente: el kernel always-on y el router eligen la skill y los gates solos:

| Qué le pedís a tu IA | Qué se activa |
|---|---|
| `"Planificame una app de reservas con auth y pagos"` | `odd-workflow` + `egm-spec-review` (si es grande) -> plan `odd/tasks/` |
| `"Hacé una landing limpia para un estudio de cerámica"` | `design-driven` (spec de producto + pitch 3 opciones -> `DESIGN_SYSTEM.md` -> `verify-frontend-gates.mjs`) |
| `"Sumá un endpoint POST /orders con Prisma"` | `backend-driven` (`verify-backend-gates.mjs` de seguridad y queries) |
| `"Escaneá este repo externo antes de leerlo"` | `prompt-shield` (`safe_read.py` en cuarentena offline) |
| `"Envolvé nuestras llamadas MCP para ahorrar tokens"` | `mcp-code-mode` (carga progresiva y filtrado por código) |
| `"Pulí este panel dark-mode estilo Liquid Glass"` | `apple-hig-liquid-glass` (contraste, espaciado, accesibilidad y profundidad) |

| Comando (Humanos y Agentes) | Para qué sirve |
|---|---|
| `node install.mjs --target <dir>` | Instalador interactivo (TTY) o default `full` + `frontier` (non-TTY / `--yes`) |
| `node 00-meta-skills/skill-router/scripts/skill-router.mjs --query "<tarea>"` | Ver qué skills y fase elige el router |
| `node 05-frontend/design-driven/scripts/verify-frontend-gates.mjs --srcDir src --webDir .` | Auditoría determinista de frontend, tokens, motion y HTML |
| `node 04-backend/backend-driven/scripts/verify-backend-gates.mjs --srcDir src --rootDir .` | Auditoría determinista de seguridad y API backend |
| `python 03-ai-ml/prompt-shield/scripts/safe_read.py "<target>"` | Escaneo offline fail-closed de prompt injection y esteganografía |
| `pnpm check` | Corre `doctor` + `spector --strict` + `audit:tier2 --strict` + `audit:prompts` |

---

## Flags principales del instalador

| Flag | Default | Propósito |
|---|---|---|
| `--target <dir>` | global | Instala en un proyecto, inyecta `skillsGV:kernel` y blinda `.gitignore` |
| `--tier <full\|extended\|core>` | `full` (`core` si `small`) | `full` (todas las entradas activas), `extended` (core + roles/frameworks) o `core` (base esencial) |
| `--model-tier <frontier\|small>` | `frontier` | `frontier` (invariantes concisas + `[Beyond-Baseline]` con evidencia) o `small` (checklists estrictos, `<= 3` skills/turno) |
| `--yes, -y` | off | Saltea el wizard interactivo en TTY y aplica los defaults resueltos |
| `--emit-harness-config` | off | Opt-in: agrega reglas `permissions.deny` destructivas universales en `.claude/settings.local.json` (solo proyecto + `claude-code`) |
| `--tool <id>` | auto-detect | Elegí herramientas puntuales; IDs inválidos devuelven exit `2` y 0 detectadas exit `1` |
| `--symlink` | copy | Crea symlinks/junctions para editar en vivo (nunca borra carpetas reales reemplazadas) |
| `--skills <a,b>` / `--only <cats>` | todo el tier | Instala solo entradas o categorías puntuales (omite el wizard) |
| `--verbose, -v` | off | Muestra detalle archivo por archivo en `--dry-run` |
| `--rollback` / `--uninstall` | — | Revierte la última generación (incluyendo `tier`) o desinstala solo lo registrado en el manifiesto |

---

## Compatibilidad y alcance honesto de evaluaciones

- Compatible con **Gentle-AI 5.3.1** (flujo ODD `default-inline`, ver [`AGENTS.md`](AGENTS.md)).
- **Lint estructural (`--lint-score`)**: valida frontmatter YAML, permisos, tamaños y referencias rotas en las **261 skills** (puntaje estático no empírico; no mide desempeño real de un LLM).
- **Seguridad estática (`pnpm spector -- --strict`)**: escáner propio en Node puro con **13 chequeos deterministas** (`LP1`, `AR1`, `AR2`, `TT5`, `SC1–3`, `SC8`, `SC10`, `DS1`, `PE1`, `EA1`, `TT1`) y baseline SHA-256 (**no** es un binario ni certificación oficial de NVIDIA).
- **Prompt audit (`pnpm audit:prompts`)**: detecta rutas locales hardcodeadas, drift de versión, peso del registro y densidad de imperativos en mayúsculas.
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

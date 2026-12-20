---
name: catalog-usage
description: "Trigger: instalar skills, catálogo de skills, usar el catálogo, skill-sync, install-skills, onboarding, rollback, uninstall. Onboarding y operación del catálogo para agentes: instalación, uso diario y mantenimiento."
license: MIT
compatibility: Requires Node 20+. Windows-first (pure Node scripts, no Bash). Cross-platform (Windows, macOS, Linux).
metadata:
  trigger: ["catalogo", "catálogo", "catalogo de skills", "usar el catalogo", "onboarding"]
  scope: [global, project]
  version: "1.0.0"
allowed-tools: Read Bash(node:*)
---

# Catalog Usage — Onboarding y Operación del Catálogo

## Cuándo usar esta skill

- Primer contacto con el catálogo: un agente recién instalado necesita saber cómo instalar, usar y mantener el sistema.
- El usuario pregunta cómo instalar skills, qué es el catálogo, cómo usarlo día a día o cómo mantenerlo.
- Delimitación: esta skill da el mapa del sistema; la ejecución detallada de una sincronización cross-tool vive en [skill-sync](../skill-sync/SKILL.md), y crear skills nuevas en `skill-creator`.

## Instalación

La lista de agentes soportados, flags (`--tier`, `--model-tier`, `--yes`, `--emit-harness-config`, `--rollback`, `--uninstall`) y la regla para que la IA pregunte tier/modelo viven en una única fuente de verdad: [skill-sync](../skill-sync/SKILL.md).

Resumen mínimo (preview primero):

```bash
node install.mjs --target <ruta> --dry-run
node install.mjs --target <ruta>
```

Por defecto se instala `full` + `frontier` (en terminal interactiva humana pregunta ambas opciones; con `--model-tier small` ajusta el tier por defecto a `core`).

### Si algo sale mal

- `--rollback`: revierte la última generación registrada (restaura `tier`, archivos sobrescritos y configuración).
- `--uninstall`: elimina únicamente archivos propios registrados en el manifiesto; conserva archivos ajenos o editados.

## Cableado Engram

La memoria persistente entre sesiones se cablea con el binario Engram, no con una skill:

```bash
engram setup claude-code
```

Sustituir `<agente>` según corresponda. Después, seguir la convención de `engram-integration`: guardar decisiones y bugs con `mem_save` apenas ocurren, y buscar con `mem_search` antes de asumir que no existe contexto previo.

## Flujo diario

1. Correr el router antes de cualquier turno que pueda invocar otra skill:
   ```bash
   node ./00-meta-skills/skill-router/scripts/skill-router.mjs --query "<tarea>" [--diff <lineas>] [--json]
   ```
2. Tier 0 (9 skills base) ya está siempre cargado; leer únicamente los cuerpos de las skills listadas en `tier1toLoad`.
3. Trabajo chico (entendido, riesgo contenido y resumible desde `git diff`) va directo inline. Trabajo grande sigue el protocolo ODD (`odd-workflow`): Auto-EGM (`egm-spec-review`) -> `odd/tasks/<feature>.md` -> commits por slice (~400 líneas) -> verificación determinista.
4. Para cambios High-Risk (`1–6`), sumar como máximo **1 crítico ciego** o `judgment-day` antes del PR.

## Mantenimiento

Actualizar el catálogo local y reinstalar:

```bash
git pull
node 00-meta-skills/skill-sync/scripts/install-skills.mjs --dry-run
node 00-meta-skills/skill-sync/scripts/install-skills.mjs
```

Agregar una skill nueva (los gates son obligatorios y viven en el mismo commit):

1. Crearla con `skill-creator`: nombre lowercase-hyphen igual a la carpeta, descripción de una línea trigger-first, `allowed-tools` presente.
2. Registrarla en `SKILLS.md` (tabla de su categoría + contador actualizado) y en `AGENTS.md` (tabla de categorías + Auto-Invoke List) en el mismo PR: el validador estricto falla si los índices quedan desincronizados.
3. Gate mecánico: `node 00-meta-skills/skill-validator/scripts/validate-skills.mjs --strict` debe terminar en exit 0.
4. Regenerar los índices derivados: `node 00-meta-skills/skill-loader/scripts/skills-loader.mjs --emit-registry` (actualiza `.atl/skill-registry.md`; si cambió el texto de una skill Tier 0, también `--emit-tier0`).
5. Si la skill solapa semánticamente con otra, delimitar el grupo en `00-meta-skills/skill-router/references/overlap-matrix.json` y agregar el fixture correspondiente en `overlap-smoke-tests.json`.

## Solución de problemas

| Síntoma | Fix |
|---|---|
| `--strict` falla con `index-sync-missing-skill` o `registry-entry-missing` | La skill nueva no está registrada: sumarla a `SKILLS.md` y `AGENTS.md` en el mismo commit y regenerar el registro con `--emit-registry`. |
| Contador desactualizado en prosa («N skills») tras alta o baja | Actualizar el contador en `SKILLS.md`, `AGENTS.md`, `README.md`, `README.es.md` y `harness-map.md`, y regenerar con `--emit-registry`; buscar el número viejo para cazar residuos. |
| Router devuelve un primario equivocado | Trigger demasiado genérico compartido entre skills: afilar los triggers del frontmatter y cubrir el caso con un fixture. |

## Referencias

- [skill-sync](../skill-sync/SKILL.md) — instalador cross-tool y estrategias de sincronización.
- [AGENTS.md](../../AGENTS.md) — reglas globales, arranque del harness y Auto-Invoke List.
- [SKILLS.md](../../SKILLS.md) — índice completo del catálogo.

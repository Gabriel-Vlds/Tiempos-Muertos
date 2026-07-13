---
applyTo: "api/*.php"
description: "Use when editing SQL in API endpoints. Enforce compatibility with MySQL strict mode and only_full_group_by."
---

# API SQL Strict-Mode Guardrail

When modifying API SQL queries, keep compatibility with strict mode, especially only_full_group_by.

## Rules

1. Any selected non-aggregated expression must be listed in GROUP BY.
2. If a selected value is derived from a grouped field, aggregate it or move derivation to grouped expression safely.
3. Avoid adding extra selected columns without reviewing GROUP BY implications.
4. Prefer explicit aliases for period keys and labels used by frontend charts.

## Validation Checklist

1. Endpoint returns HTTP 200 for representative filters.
2. Query works for all supported periods and branches.
3. No SQL branch diverges in grouped fields across mes, semana, dia.
4. PHP syntax check passes for edited files.

## Notes For Trend Endpoints

- Changes in api/tendencia.php and api/uptime_vs_downtime.php must preserve period key consistency used by assets/js/app.js.
- Keep output structure stable for chart normalizers in frontend.

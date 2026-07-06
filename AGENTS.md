# AGENTS.md

This file helps AI coding agents work safely and quickly in this repository.

## Project Scope

Web dashboard for downtime and uptime analysis.

- Frontend: Alpine.js state in assets/js/app.js
- Charts: Chart.js and amCharts 5
- Backend: PHP endpoints in api
- Data access and shared helpers: includes

Read first:
- [README](README.md)
- [Main page structure](index.php)

## Run And Validate

No build step is required.

Typical local validation:
- PHP syntax check: php -l api/*.php includes/*.php
- Open app through Apache at htdocs path
- Validate endpoint health from browser or terminal using query params

## High-Value Files

- [Frontend state and chart lifecycle](assets/js/app.js)
- [Dashboard styles](assets/css/styles.css)
- [Trend data endpoint](api/tendencia.php)
- [Uptime vs downtime endpoint](api/uptime_vs_downtime.php)
- [Shared endpoint helpers](includes/helpers.php)

## Conventions

- Language in code and UI is Spanish.
- Keep naming style consistent with each file:
  - JS: camelCase
  - PHP variables: snake_case or existing local style
  - CSS classes: existing style in file
- Prefer minimal patches and avoid unrelated reformatting.

## Chart-Specific Guardrails

When editing trend and uptime chart behavior:

1. Treat amCharts Root lifecycle as critical.
- Never create a new root in the same DOM node before previous root is fully disposed.
- Reuse or dispose cleanly before recreating.

2. Keep container sizing deterministic.
- Avoid duplicate or conflicting CSS rules for the same chart container.
- Ensure parent container has explicit effective height when child uses 100 percent height.

3. Separate concerns.
- Trend chart sizing and uptime chart sizing can diverge; do not rely on shared assumptions.
- Verify selectors target only intended chart container.

4. Validate data before render assumptions.
- Confirm api/tendencia.php returns expected rows for the selected period and filters.
- If series exist but lines are not visible, inspect series settings and plot area size first.

## Required Verification After Chart Changes

Run this checklist before finalizing chart edits:

1. Trend chart
- Periods mes, semana, dia render visible lines.
- Legend does not collapse plot area.

2. Uptime vs downtime
- Canvas is not oversized or clipped.
- Proportions remain usable on desktop and mobile widths.

3. API behavior
- trend endpoint returns 200 for active filters.
- No new PHP syntax errors in edited files.

## Do Not

- Do not replace whole chart modules for small visual fixes.
- Do not apply global CSS overrides for canvas or chart containers without checking all views.
- Do not remove single-flight and lifecycle protections unless explicitly requested.

## Customizations In This Repo

- [Chart diagnostics custom agent](.github/agents/chart-doctor.agent.md)
- [Trend triage skill](.github/skills/trend-triage/SKILL.md)
- [Trend visibility instruction](.github/instructions/trend-visibility.instructions.md)
- [API SQL strict-mode instruction](.github/instructions/api-sql-strict.instructions.md)

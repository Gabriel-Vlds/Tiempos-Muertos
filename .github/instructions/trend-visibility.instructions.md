---
applyTo: "{assets/js/app.js,assets/css/styles.css,api/tendencia.php,api/uptime_vs_downtime.php,index.php}"
description: "Use when diagnosing trend line visibility, amCharts sizing, legend layout, or oversized uptime chart behavior."
---

# Trend Visibility And Sizing Playbook

Use this playbook for issues like:
- trend lines not visible even when data exists
- chart appears tiny in a corner
- legend dominates and plot area becomes too small
- uptime chart appears too large compared to trend chart

## Investigation Order

1. Confirm data first
- Validate response from api/tendencia.php with active filters and selected period.
- If response is empty, fix query or filters before touching chart rendering.

2. Confirm DOM and container size
- Verify chart host element exists under chart-tendencia.
- Verify computed width and height are non-zero.
- Check for duplicate CSS blocks targeting the same chart class.

3. Confirm amCharts lifecycle
- Reuse existing Root if alive.
- If disposing, ensure cleanup completed before creating a new Root.
- Never create a second Root on the same host node.

4. Confirm series visibility settings
- Validate line series are not accidentally hidden by fill-only or stacked area settings.
- Keep stroke width visible and color contrast sufficient.

5. Validate legend impact
- If many series exist, use compact legend layout.
- Ensure legend height does not consume most of chart height.
- Use scrollable legend only with explicit bounded height.

## Safe Change Strategy

- Prefer one focused change at a time and verify result after each change.
- Avoid simultaneous major CSS and JS layout rewrites.
- Keep rollback path clear by editing only the minimum required lines.

## Mandatory Post-Change Checks

1. Trend view renders visible lines in mes, semana, dia.
2. Uptime view does not expand unexpectedly.
3. No JS or PHP errors introduced.
4. API status remains 200 for tested filters.

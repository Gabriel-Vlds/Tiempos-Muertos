---
name: trend-triage
user-invocable: true
description: "Diagnose and fix tendencia line visibility and chart sizing issues in this project. Use when lines are missing, chart is tiny in a corner, legend dominates, or uptime chart is oversized."
---

# Trend Triage

Use this skill to troubleshoot chart issues centered on tendencia and related uptime sizing.

## What This Skill Does

1. Checks if data is present and valid from API endpoints.
2. Checks amCharts root lifecycle reuse and cleanup.
3. Checks CSS container sizing conflicts and duplicate selectors.
4. Checks series visibility settings for stroke, fill, stacking, and opacity.
5. Applies a minimal, reversible fix and validates syntax.

## Required Inputs

- Current filters used by the user if available.
- The specific view and period where issue appears.

## Investigation Steps

1. Validate endpoint data:
- api/tendencia.php
- api/uptime_vs_downtime.php

2. Validate DOM targets:
- chart-tendencia
- chart-uptime

3. Validate sizing chain:
- seccion-grafica
- grafica-amcharts
- tendencia-amcharts-host

4. Validate rendering settings in app.js:
- chart and legend layout settings
- series stacked/fill/stroke setup

5. Apply smallest fix and run checks:
- get_errors on edited files
- endpoint health check when relevant

## Success Criteria

- Trend lines are visible in mes, semana, dia.
- Plot area remains readable with multiple formats.
- Uptime chart size is proportional to its section.
- No new syntax errors in edited files.

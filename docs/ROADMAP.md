# Development Roadmap

## Phase 0 — Technical Feasibility
Status: implementation complete; Chrome smoke validation remains documented in
`PHASE0_VALIDATION.md`.

The retained spike covers WXT/Manifest V3, Chrome Side Panel wiring, local HTTP,
runtime host permissions, session credentials, isolated script feasibility, and
the GitHub entry point. Development-only controls are hidden from the normal client.

## Phase 1 — Core API Client
Status: implementation complete; regression checks remain part of browser acceptance.

Includes HTTP editing/execution, parameters, headers, bodies, response viewing,
cancellation/timeouts, host permission handling, saved requests, and redaction.

## Phase 2 — Environments and Authentication
Status: implementation and Phase 2.5 UI refinements complete; manual Chrome
acceptance remains pending. Do not begin Phase 3 until that gate is resolved.

Includes generic authentication, scoped variables, environment management,
session-only credentials and extraction, nested folders, request tools, cURL preview,
and the resizable/collapsible workspace. See `PROGRESS.md`, `PHASE2_VALIDATION.md`,
and `SIDEBAR_VALIDATION.md` for implementation and pending checks.

## Phase 3 — Script Engine
Status: not started.

Planned scope: pre-request scripts, post-response scripts, runtime variables,
assertions, and production-safe isolated execution. Define its contract and threat
model after Phase 2 browser acceptance.

## Phase 4 — Backend and Sharing
Status: not started. No backend or cross-user sharing exists.

## Phase 5 — GitHub Integration
Status: not started beyond the retained Phase 0 entry-point feasibility spike.

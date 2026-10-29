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
acceptance remains pending. Phase 3 was subsequently authorized despite this
earlier gate; the outstanding manual checks carry forward.

Includes generic authentication, scoped variables, environment management,
session-only credentials and the now-retired Extract prototype, nested folders, request tools, cURL preview,
and the resizable/collapsible workspace. See `PROGRESS.md`, `PHASE2_VALIDATION.md`,
and `SIDEBAR_VALIDATION.md` for implementation and pending checks.

## Phase 3 — Script Engine

Status: implementation closed on 2026-10-21 after source review and successful
formatting, lint (six warnings), typechecking, and production build checks.
Chrome runtime acceptance remains pending; unverified requirements are not marked
as acceptance-complete.

Implemented scope: request-level pre/post scripts, bounded Postman `pm` APIs,
environment-scoped session variables, console, assertions, CodeMirror editors,
script persistence, and isolated execution. The legacy Extract tab and execution
path are removed; saved rules remain inert migration data. See the closure handoff
in `PROGRESS.md` and the scope semantics in `ARCHITECTURE.md` for remaining issues.

## Code Quality & Refactoring — Before Phase 4

Status: next development stage; not started by the Phase 3 handoff.

Resolve the recorded hook warnings and Phase 3 defects in focused changes. Review
execution orchestration, sandbox lifecycle, validation/persistence boundaries,
editor behavior, saved-tree responsibility, and bundle size. Complete and record
the pending Chrome regression/security checks. Preserve existing request data,
session-only secrets, and the removal of Extract. No new product features or
backend implementation belong to this stage. See `PROGRESS.md` and `CODE_QUALITY.md`.

## Phase 4 — Backend and Sharing

Status: local workspaces implemented by later scoped request; Chrome acceptance
pending. Backend and cross-user sharing have not started.

## Phase 5 — GitHub Integration

Status: not started beyond the retained Phase 0 entry-point feasibility spike.

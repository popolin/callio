# Development Progress

## Current Phase
Phase 1 — Core API Client implemented. Typecheck and production build pass;
Chrome acceptance verification remains pending. Stop at Phase 1.

## Completed
- [x] React/WXT MV3 side panel with a responsive saved-request list and editor.
- [x] GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS; editable URL; enabled/disabled
      query and header rows; JSON, raw text, and no-body modes.
- [x] Local HTTP execution with host-specific permission requests, cancellation,
      30-second timeout, loading state, and network/permission/JSON error messages.
- [x] Response status, elapsed time including body reading, decoded body byte size,
      formatted JSON or text, headers, and redacted copying. Non-2xx responses remain
      inspectable responses rather than network errors.
- [x] Named local request CRUD in chrome.storage.local, deletion/discard confirmation,
      schema checks, and visible storage errors. No response/history persistence.
- [x] Sensitive row flags, recognizable-secret redaction, placeholders on save, and
      omission of raw/sensitive bodies. Response redaction leaves raw data unchanged.
- [x] Preserved Phase 0 tools, isolated runtime, role tokens, and GitHub open action.
      Phase 0 and Phase 1 share the local fetch transport.
- [x] No backend, database, new dependencies, automated tests, or later-phase features.

## Last Validation — 2026-10-21
- `npm run typecheck`: passed.
- `npm run build`: passed.
- `git diff --check`: passed.
- Inspected generated MV3 manifest: side panel, existing localhost/Postman Echo hosts,
  optional HTTP(S) hosts, sandbox CSP, and GitHub content script retained.
- User reports Phase 0 HTTP execution through Postman Echo was successfully verified.
  Older progress described loopback-only behavior; inspected code already used Echo.
- Chrome Phase 1 execution, storage reload, permissions, clipboard, and visual checks:
  not run in this session. Build/typecheck do not establish browser acceptance.

## Decisions
- Retained npm workspaces, strict TypeScript, WXT, React, and lightweight CSS.
- Separate typed request model, privacy helpers, HTTP execution, storage, and UI.
- Requests execute inside the extension; cookies are omitted and redirects blocked.
  GET/HEAD bodies are retained in the editor but omitted from execution.
- Optional HTTP(S) manifest patterns allow arbitrary APIs without granting all hosts.
  Send requests only the selected host directly in its click handler; Chrome host
  grants cover a scheme/hostname, including all ports, rather than individual URLs.
- Saved definitions use `callio:requests:v1`. Runtime credentials remain in memory;
  recognized sensitive fields become `{{REDACTED}}`. Raw and marked-sensitive body
  text is omitted. Placeholders are templates only; users replace them manually.
- Phase 0 scripts/session tokens remain in separate tools and do not run through
  the new request editor.

## Known limitations
- Redaction is heuristic. Mark custom private fields/body Sensitive; arbitrary
  secrets in unrecognized names, URL paths, or ordinary text cannot be guaranteed
  detectable. Inspect definitions before saving. Raw bodies are never persisted.
- Chrome controls forbidden headers; common controlled header names produce a
  clear error. Cookie-based requests and redirects are deliberately unsupported.
- Response size is decoded body bytes, excluding headers and compressed wire size.
  Bodies are held in memory and displayed as text/JSON; binary previews, streaming,
  large-response limits, and syntax highlighting are deferred.
- Chrome can report network/TLS/redirect failures indistinguishably; the UI lists
  likely causes without asserting a diagnosis.
- Storage writes are intended for one panel at a time; no concurrent-edit merging.
- ROADMAP.md is empty; used the explicit Phase 1 request and PRODUCT_SPEC phase list.
- No environments, authentication manager, variable resolution, import/export,
  sharing, backend, or scripting editor added.

## Next Steps
Complete `docs/PHASE1_VALIDATION.md` in Chrome with synthetic data and record the
results here. Existing Phase 0 sandbox/GitHub checks remain in PHASE0_VALIDATION.md;
select **Phase 0 tools** before following that checklist. Do not begin Phase 2.

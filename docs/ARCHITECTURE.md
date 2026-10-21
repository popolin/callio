# Architecture — Phase 0

This file was empty at the start of the spike. These decisions cover technical
feasibility only; they do not define the future product architecture.

## Extension boundaries

- Existing npm workspaces, WXT, React, TypeScript (strict), Chrome Manifest V3.
  Keep npm and its existing lockfile for this spike; no package-manager migration.
- Minimum Chrome 116 for `sidePanel.open`. WXT generates `sidepanel.html` and the
  `side_panel` manifest entry. No popup: clicking the action opens the panel.
- A content script on GitHub PR pages adds one explicit open button. Its click
  sends a message to the background service worker, which validates the sender's
  PR URL and calls `sidePanel.open` immediately to preserve the user gesture.
  No GitHub API, PR data collection, or automated page actions.
- HTTP execution runs in the trusted side panel, never in a content script or
  backend. Only HTTP `localhost` and `127.0.0.1` targets are permitted. Host
  permissions cover these hosts; runtime validation rejects credentials in URLs
  and non-loopback targets. Redirects are rejected, cookies omitted, timeout 5s.
  This is a fixed GET/JSON echo spike, not a general request editor.

## Authentication

`chrome.storage.session` uses distinct `phase0:local:admin` and
`phase0:local:customer` keys. Each run seeds synthetic values only. The executor
reads the selected role and overwrites any script-provided Authorization header
with `Bearer <selected token>`. No token is given to scripts or content scripts.
The default session-storage access level remains trusted extension contexts only.
There is no login, refresh, durable persistence, or environment manager.

## Script isolation and communication

The panel embeds a bundled manifest sandbox page with an opaque origin (no
`allow-same-origin`). It has no extension API access. Only this sandbox permits
`unsafe-eval`; trusted extension pages retain the MV3 default CSP. Network and
other resource access in the sandbox are denied with `default-src 'none'` and
`connect-src 'none'`; bundled scripts and blob workers are explicitly allowed.

The parent transfers a private MessagePort after the iframe loads. The sandbox
accepts setup only from its parent window. Requests and results use structured
cloning and correlation IDs over that port. Each invocation runs in a fresh
worker, terminated on success, failure, or a 1s timeout. The trusted parent also
has initialization and response deadlines. A worker prevents an infinite script
loop from blocking the sandbox's timer. `new Function` is used only in that worker.

Flow: pre-request script → cloned request → trusted executor attaches token →
localhost echo → cloned response → post-request script → React result display.
Scripts cannot directly ask the executor to make additional requests. Returned
request data still passes the executor's loopback restriction. Post scripts receive
only the supplied response (the synthetic mock deliberately echoes its fake token).
This is a feasibility boundary, not a production claim of resource-exhaustion
resistance; memory/message-size limits and production script API design are deferred.

## Validation limits

Automated tests are deferred at the user's request. Build and strict typecheck
pass; these do not prove Chrome CSP enforcement, extension APIs, host permissions,
or user-gesture behavior. The synthetic mock endpoint is in
`apps/extension/scripts/mock-server.mjs`. A Chrome smoke checklist is supplied in
`docs/PHASE0_VALIDATION.md`. Browser validation remains a gate before declaring
Phase 0 feasible. No backend, database, proxy, or Phase 1 features were added.

## References

- [Chrome sidePanel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- [Manifest sandbox](https://developer.chrome.com/docs/extensions/reference/manifest/sandbox)
- [Session storage](https://developer.chrome.com/docs/extensions/reference/api/storage)
- [Extension cross-origin requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests)

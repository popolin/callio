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

## Phase 1 — Core API client

The main side panel is now the API client; **Phase 0 tools** retains the original
sandbox/token-session feasibility interface. Earlier Phase 0 transport descriptions
above are historical: the retained spike targets Postman Echo's `/post` endpoint.
Its HTTP execution and the new client share `lib/transport.ts`, enforcing local
fetch with cookies omitted, redirects blocked, and caching disabled. The original
spike retains its five-second timeout and separate synthetic role-token handling.

`lib/client/model.ts` defines the request definition (stable ID, name, method, URL,
parameter/header rows and body mode) and response metadata. No future-feature
scaffolding or variable resolver is introduced. `http.ts` validates requests,
checks host permission, creates Headers, validates JSON bodies, and executes with
a cancellable 30-second deadline. GET/HEAD omit bodies. Responses preserve their
raw text/parsed JSON in memory, including non-2xx statuses; malformed declared JSON
produces a warning with the text still accessible. Timing includes body reading;
size is decoded body bytes, excluding response headers.

The manifest retains localhost, 127.0.0.1, and Postman Echo host access. Optional
`http://*/*` and `https://*/*` declare eligibility for arbitrary APIs, without
install-time unrestricted access. The Send click calls permissions.request for
only the selected scheme/hostname before awaiting, preserving user activation.
The executor checks the grant again. Redirects require manually entering the final
URL and granting that host. See [Chrome permissions API](https://developer.chrome.com/docs/extensions/reference/api/permissions).

`storage.ts` owns versioned `chrome.storage.local` request CRUD under
`callio:requests:v1`, with shape validation and errors propagated to the UI. No
responses or history are written. `privacy.ts` sanitizes definitions before writes:
recognized sensitive header/query/JSON names and explicitly sensitive rows become
`{{REDACTED}}`; raw and marked-sensitive body text is omitted. Recognizable token
patterns are also redacted. Placeholders require manual replacement for execution;
no interpolation is implemented. Custom secrets must be explicitly marked sensitive.
Redaction is heuristic, especially for arbitrary URL paths and free-form strings.

Response rendering and copying use a separate redacted representation, including
recognized keys/patterns and known sensitive input values echoed back by an API.
Raw response objects remain unchanged and are never rendered as HTML. The UI uses
plain React and CSS, with a stacked saved-request list at narrow side-panel widths.
No dependencies, backend, authentication manager, or later-phase features added.

## Phase 2 — Generic authentication and variables

`lib/client/context.ts` resolves variables immediately before extension-local HTTP
execution: Runtime > Request > Environment > Global. Placeholder names are trimmed,
so `{{token}}` and `{{ token }}` are equivalent. The same resolver handles URL,
query parameters, headers, bodies, and authentication. Nested resolution detects
missing values and cycles. Whole placeholders in valid JSON strings preserve JSON
value types. Host permission requests remain synchronous in the Send click handler
before the first await; the existing MV3 transport remains unchanged.

Authentication is request configuration: No Auth, Bearer Token, Basic Auth, or API
Key. Each credential input accepts either a raw value or variable reference, with
no separate input modes. Durable auth definitions contain only complete variable
references; raw or mixed literal/template credentials are blanked before request
storage. Session credentials are keyed by environment and request ID. Authentication
resolves inputs immediately before execution, rejects unresolved placeholders,
overrides conflicting header/query fields, and retains optional JWT expiry detection.
No roles or profiles are created or selected by the current UI.

Any request may declare response extractions containing a simple dot path, variable
name, sensitive flag, and Session scope. Successful JSON responses produce runtime
variables in the active environment, reusable by any subsequent request. Extraction
supports all JSON value types and own-property paths, without evaluating scripts.
All rules validate before committing a single session write; failed extraction
leaves previous variables unchanged and keeps the HTTP response inspectable.
Sensitive extracted values are redacted in the response viewer and copied output,
including custom response keys. Response bodies are never durably stored.

`callio:context:v1` in local storage holds environment/global definitions and active/
default environment IDs. `callio:requests:v1` holds sanitized templates, auth types/
references and extraction rules. `callio:session:v1` contains sensitive variable
values keyed by scope/row ID, environment-specific runtime rows, and raw request
auth inputs. Non-sensitive extracted values also remain session-only. Save settings,
request Save, and Send persist context/session edits; successful extraction writes
session state immediately. Internal cleanup can remove Phase 2 secrets and runtime
values, but the Environment Editor does not expose a clear-session control.
Chrome's default trusted-context session access remains intact; no content-script
or sandbox access was added. Panel closure preserves session storage; browser restart
or extension reload clears it. Concurrent editor merging remains unsupported.

Compatibility code reads previous profile references and converts them into generic
request auth plus `legacy_<profile-id>_token` session variable references. Associated
login requests receive ordinary extraction rules. Existing profile credentials are
moved within session storage; profiles are retained only as legacy metadata so old
unsaved definitions remain recoverable. Saving a migrated request persists its new
configuration. Missing legacy metadata produces a visible error rather than silently
sending without auth. Existing Phase 1 definitions require no migration. The retained
Phase 0 feasibility tools still use their separate synthetic role tokens; these do
not participate in the client authentication model.

Unmarked arbitrary free text still relies on heuristic redaction. Use sensitive
variables for custom secrets. No backend, advanced OAuth/refresh, export, or new
scripting capabilities are included.

## Saved request folders and creation menu

The sidebar has one keyboard-accessible creation menu, driven by a small list of
supported item kinds. Only HTTP Request and Folder are implemented. HTTP definitions
now carry `type: 'http'` and an optional `folderId`; loading older definitions supplies
HTTP/root defaults without replacing IDs or changing authentication references.

Folders are stored separately under `callio:folders:v1` with stable IDs and nullable
parent IDs. Folder loading validates parent links and rejects cycles. The folder icon and label form a single expand/collapse button with
`aria-expanded`; there is no separate chevron, folder view or visible Root item.
The header + creates top-level items; folder context actions create nested items.
Expansion state remains independent of the selected request. New HTTP requests remain drafts in the existing editor until Save.
Folders persist immediately and begin inline naming; Enter/blur confirms, Escape
cancels the rename. Blank names retain the previous name.

Saved requests move through request-to-folder drag-and-drop. The validated move
persistence updates folder metadata without resaving editor content or touching
session credentials; there is no redundant Move to field in the request editor.
Confirmed folder deletion removes the full descendant subtree and its requests in
one local-storage write. The confirmation lists nested-folder and request counts;
canceling preserves all data. Storage writes still assume a single panel editor.
No additional protocols or sharing features are introduced.


## Sidebar UX refinement

`SidebarMenu` provides one menu implementation for creation, folder and request
context actions. Menus render through a fixed-position portal so the scrollable
sidebar does not clip them; viewport bounds, keyboard arrows/Home/End, Escape,
Tab, outside click and focus restoration are handled centrally. Ellipsis space
is always reserved; CSS reveals actions on hover, focus, selection, open menus,
and devices without hover. No new UI framework or dependencies are introduced.

Folder/request duplication reads saved definitions only. Recursive folder copies
map every folder and request to a fresh ID, preserve parent relationships, and
write the new folders and requests together. Child row IDs are regenerated and
request sanitization runs again; session storage and response data are never read
or copied by duplication. Inline rename and move update only saved metadata,
preserving other unsaved fields in the current editor. Deleting an open saved
request clears its editor/response after explicit deletion confirmation.

Request dragging uses native browser drag-and-drop, a private MIME type and an
in-panel active source ID, then reuses the existing validated move persistence.
Only existing request-to-folder moves are accepted, including collapsed folders;
there is no folder drag/reorder or sorting. Single-panel mutation locking prevents
overlapping sidebar writes; cross-panel conflict resolution remains deferred.

Copy link produces `chrome-extension://<installation-id>/sidepanel.html#request=<id>`
or `#folder=<id>`. Opening that local extension page, including in a normal browser
tab, loads saved data and selects the referenced item, expanding ancestor folders.
Hash changes also navigate within an open page; request navigation uses the existing
unsaved-change confirmation and never executes HTTP automatically. Missing local
items show an error. Links require the same installed extension and local data;
there is no cross-user/device sharing, backend URL or public resource exposure.


## Request variable table

The Variables drawer projects existing scopes and placeholder references into a
Name/Value table. HTTP metadata supplies reference names only, never rows of its own.
Source labels and missing/circular indicators use the existing resolver. Existing
global definitions remain readable without a global management interface.

Temporary edits live in `Session.requestOverrides`, keyed by environment/request,
with sensitive values in the existing session variable map. The resolver applies
these after saved Request variables and before Runtime, preserving scope precedence.
They are saved only to session storage through existing settings/Save/Send paths;
no override values are added to persistent request or environment definitions.
Reset removes an override. Existing extracted runtime values are supported without
introducing post-response scripts; a runtime value still takes precedence over an
edited request override, which the table explicitly indicates.

## Workspace panel layout

WorkspaceLayout preserves the mounted Saved Requests tree while independently
sizing/collapsing its column. Left width/collapse preferences use
`callio:workspace-layout:v1` in local storage; the existing right drawer width key
is retained. Pointer capture and keyboard separators resize panels without routing
pointer events through request drag/drop handlers. Narrow layouts stack the left
tree; collapsed mode keeps only an expansion control.

RequestTools measures its actual available width with ResizeObserver. At 626px or
more it uses explicit grid tracks for editor (minimum 320px), right resize divider,
drawer (minimum 260px), and far-right toolbar. Drawer width clamps to the remaining
space, with a maximum of 600px. Below that minimum sum, overlay is the fallback.
Editor/drawer scroll independently; only fallback mode uses absolute positioning.
No resolver, transport, cURL generation or request-storage schema changes are needed.

## Central environment editing

ContextManager is a compact sidebar selector with New Environment and View/Edit
Variables actions. EnvironmentEditor owns an isolated draft in the central workspace
and its header menu owns Set as default, Rename, Duplicate, and Delete. Exactly one
default environment ID is persisted; changing it updates the selector indicator,
duplication preserves it, and deletion repairs it. HTTP RequestTools stays mounted
under a hidden wrapper so request/editor state survives; tree navigation is disabled until
closing the environment editor. Unsaved environment drafts require confirmation
before close/replacement. Existing environment configuration/session persistence is
reused on Save; only that environment's session variable keys are merged/replaced.

Existing environment/variable IDs survive edits. Duplication generates fresh IDs,
copies definition/non-sensitive values only, and leaves all credentials and sensitive
session values behind. Delete protects the last environment, confirms the operation,
clears its scoped session records, and repairs active/default references. No resolver,
transport, cURL, backend or storage-key migration is introduced by this UI change.

# Callio Architecture

## Phase 5.4 — Shared content synchronization

Shared workspaces use separate API-backed content. Authenticated members fetch a
consistent workspace snapshot from `GET /workspaces/:workspaceId/content`.
The snapshot holds a workspace row lock while rechecking active membership, so
removal cannot race a content read after the initial route guard.
Owners and Editors can create, update, move, duplicate, and soft-delete folders
and requests through per-resource routes. Viewers can read only. Every mutation
rechecks membership while holding the workspace row lock, changes the resource
in one transaction, increments the workspace change sequence, and appends a
change record. Request and folder updates compare resource versions; deleting
a folder tree also compares the workspace version. Unrelated request edits do
not replace the whole collection.

The side panel keeps shared content separate from Chrome local workspace
storage. It polls the selected workspace every 20 seconds and retains dirty
drafts when remote content changes. A stale save receives a conflict; the user
must compare and retry. Offline writes are not queued. The shared editor is a
JSON definition editor; a selected shared request can be opened as an unsaved
local copy for execution. Importing a local request into a shared draft requires
an explicit action. Publishing shows the complete outgoing JSON in a review
area and needs a second confirmation. The backend rejects literal values in
credential-related fields; body and script text are user-authored and require
human review because secrets can appear anywhere in them. No request execution
result or Callio session token is sent in shared content.

Live PostgreSQL, two-account, and Chrome regression verification remains
pending. See `docs/PHASE_5_4_VALIDATION.md`.

Local request saves also compare a per-request revision under the existing
browser collection lock. A stale editor or a request deleted in another panel
now reports a conflict instead of replacing the latest local row.

## Minimal extension authentication for Phase 5.3 validation

The side panel now starts the existing GitHub OAuth flow through
`chrome.identity.launchWebAuthFlow`, exchanges the one-time ticket with the
backend, and stores the opaque Callio session token in `chrome.storage.session`.
It restores the current user with `GET /auth/me` when reopened, clears expired
or rejected sessions, and offers sign out through `POST /auth/logout`. The
account UI does not alter local workspaces or saved request definitions. The
API origin is configured at extension build time with `WXT_CALLIO_API_URL` and
defaults to `http://localhost:3000` for development. The exact manual API
sequence is in `docs/PHASE_5_3_VALIDATION.md`.

Editors may rename shared workspace metadata with a current version. The
service rechecks membership under a workspace row lock, so role changes take
effect on subsequent mutations. Deletion and membership management remain
owner-only. Live OAuth, two-user API, and browser regression checks remain
pending until the required infrastructure and accounts are available.

## Phase 5.3 — Shared workspace metadata and permissions

PostgreSQL tables, columns, enum types, indexes, and constraints use snake case.
Prisma retains the existing application model and field names through database
maps. Migration `20261029030000_snake_case` renames existing objects in place
after the earlier migrations, preserving rows and applied migration checksums.

Authenticated users can create and list shared workspaces. Creation inserts the
workspace, its sole owner membership, and its first change record atomically.
Workspace reads are scoped to active membership. Owners alone may rename or soft
delete a workspace; rename requires the current version and returns a conflict on
a stale edit. All nested routes reject deleted workspaces. No folder, request,
script, environment, or credential data is uploaded by these endpoints.

A partial PostgreSQL unique index limits each workspace to one OWNER membership.
The migration checks existing rows for invalid ownership before creating the index.
Owner mutations lock the workspace row and recheck ownership in the transaction.
Invitation acceptance also locks that row before adding a membership, so deletion
cannot race acceptance. Ownership transfer demotes the old owner before promoting
the new owner within one transaction. Workspace metadata and membership mutations
increment `version` and `changeSeq` and append `WorkspaceChange` rows for future
sync. API responses serialize `changeSeq` as a decimal string.

Editors and viewers can read workspace metadata and members. Content modification
is reserved for owner and editor, but content endpoints are not part of Phase 5.3.
Local workspaces remain in the extension's existing storage. Chrome extension
login, restoration, and logout are pending end-to-end integration verification in
Phase 5.5, after the UI exists.

## Phase 5.1–5.2 audit follow-up

The API validates configuration before startup, requires a database connection
before listening, checks it on `/health`, and closes Prisma on shutdown. In
production, missing OAuth settings prevent startup; development may start without
them and returns 503 for sign in. OAuth initiation has a per-process, per-address
rate limit plus a database-wide active-flow cap guarded by a PostgreSQL advisory
lock. Expired flows are removed on new sign in attempts. Production ingress must
also rate limit requests and supply the real client address. Owner mutations lock
the workspace row and recheck `ownerId` inside the same transaction. Pending
invitations can be revoked. Live migration, GitHub, and Chrome checks remain
unverified until disposable infrastructure is available.

## Phase 5.2 — Identity and membership

The API uses GitHub's OAuth authorization-code flow with state and PKCE. The
backend keeps the GitHub client secret and exchanges the GitHub code, reads the
GitHub numeric user ID, and discards the GitHub token. A database-backed flow
record makes the callback single use. The callback redirects to one configured
Chrome identity URL with a two-minute, single-use ticket; `POST /auth/exchange`
turns that ticket into a 30-day opaque Callio bearer token. Only its SHA-256 hash
is stored. The extension stores the token in `chrome.storage.session`.
`POST /auth/renew` rotates a valid session token; `POST /auth/logout` revokes
it. Each Chrome installation has an independent session. The minimal side
panel account control now connects to this flow.

`GET /auth/me` requires a Callio bearer token. Workspace routes check active
membership and reject deleted workspaces. Owners can invite an existing Callio
user by GitHub login, change editor/viewer roles, remove members, and transfer
ownership. Invitations carry a seven-day single-use token tied to the invitee's
stable GitHub ID; the owner shares it out of band and the invitee calls
`POST /invitations/accept`. Users must sign in to Callio before being invited in
this stage. Owner transfer updates the workspace owner and both memberships in a
serializable transaction. Shared workspace metadata CRUD is described above;
definition sync remains a later stage.

Configuration requires `DATABASE_URL`, `GITHUB_CLIENT_ID`,
`GITHUB_CLIENT_SECRET`, `GITHUB_CALLBACK_URL`, and
`EXTENSION_REDIRECT_URL`, and `EXTENSION_ORIGIN` for browser CORS. The callback must be HTTPS outside localhost; the
extension redirect must be a fixed `https://*.chromiumapp.org` URL. The API never
accepts an arbitrary return URL from the caller. Deploy behind TLS and configure
the exact callback in the GitHub OAuth app. There is no password login or GitHub
PR access.

## Phase 5.1 — Shared workspace foundation

`apps/api` is a NestJS application with PostgreSQL and Prisma. Its first migration
defines users, hashed API sessions, workspaces, memberships, invitations, folders,
request definitions, and a per-workspace change sequence. Folder parents and request
folders use composite foreign keys to prevent cross-workspace references. The API
now exposes authentication and shared workspace metadata endpoints in addition
to `GET /health`. A database is required before applying migrations.

`packages/shared-contracts` defines the versioned payload that a future publishing
flow may send. Its runtime validator rejects unknown fields, invalid identifiers,
broken folder references, folder cycles, and literal auth credential fields. It
does not determine whether arbitrary URL, body, header, parameter, variable, or
script text contains a secret. The future extension review must show the exact
outgoing payload and require the user to remove private literals before upload.
The backend must enforce payload size limits and authorization when endpoints are
added. No publish path is connected yet.

Local storage keys `callio:workspaces:v1`, `callio:folders:v1`,
`callio:requests:v1`, `callio:context:v1`, and session keys remain unchanged.
Shared data will use separate API-backed state; no local workspace is migrated or
uploaded automatically. Publishing will copy definitions to new server IDs and
retain the local source. A later explicit migration may add a local server-ID map
under a new versioned key without rewriting the existing arrays.

The previous roadmap numbers GitHub PR integration as Phase 5. This backend work
uses the newer Phase 5 label from the current brief; PR integration is deferred.

## Phase 4 — Local workspaces

`callio:workspaces:v1` stores workspace IDs, names, and the active ID. Requests and
folders retain their existing storage keys and IDs and gain `workspaceId`. On first
load, existing saved items are assigned to a new Default workspace in a coordinated
local-storage write. Sensitive request bodies remain in session storage. The
existing context, execution, script, and authentication stores are unchanged.

The sidebar filters items to the active workspace. Moving a request preserves its
ID and places it at the destination root; moving a folder preserves its subtree and
IDs. Duplication generates fresh IDs and copies saved definitions only. No backend
or authentication is involved. Existing local links resolve by item ID and switch
to the owning workspace. Local collection writes use the browser Web Locks API to
serialize read-modify-write operations across extension pages. Loading rejects
invalid ownership, and a partial migration with one workspace repairs missing
assignments. Workspace deletion also removes request-scoped session credentials
and overrides. Context and session writes outside collection operations still have
no general cross-panel merge mechanism.

The initial sections record the Phase 0 spike and are historical where superseded
by later phase sections. The Phase 3 sections describe the current script boundary,
execution flow, and compatibility limits. Implementation closure does not imply
that Chrome runtime acceptance has been verified; see `PROGRESS.md`.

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
recognized sensitive header/query/JSON names and explicitly sensitive rows are
blanked in saved definitions unless they contain a variable reference; raw and
marked-sensitive body text is omitted. Recognizable token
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

Post-response scripts handle response values through `pm.response` and
`pm.environment.set()`. Runtime values remain in the active environment's session
storage. The retired Extract tab and its automatic execution are gone. Previously
saved `extractions` arrays are still validated, loaded, copied and saved unchanged;
affected requests display path/name details in the Scripts tab. They do not run.
Explicitly sensitive legacy paths still contribute to response masking.
Automatic conversion cannot preserve the legacy 2xx/JSON gate, atomic path
validation, and explicit sensitivity flag through the current `pm` API. Users must
review and rewrite those rules as Post-response scripts; existing script source is
never overwritten. Response bodies are never durably stored.

`callio:context:v1` in local storage holds environment/global definitions and active/
default environment IDs. `callio:requests:v1` holds sanitized templates, auth types/
references, script source, and any retained legacy extraction rules. `callio:session:v1` contains sensitive variable
values keyed by scope/row ID, environment-specific runtime rows, and raw request
auth inputs. Script-generated values remain session-only. Save settings, request
Save, and Send persist context/session edits; script updates write session state
after execution. Internal cleanup can remove Phase 2 secrets and runtime
values, but the Environment Editor does not expose a clear-session control.
Chrome's default trusted-context session access remains intact; no content-script
or sandbox access was added. Panel closure preserves session storage; browser restart
or extension reload clears it. Concurrent editor merging remains unsupported.

Compatibility code reads previous profile references and converts them into generic
request auth plus `legacy_<profile-id>_token` session variable references. Associated
login paths remain in profile metadata and are displayed as migration guidance in
the Scripts tab. Existing profile credentials are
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
Reset removes an override. Existing runtime values remain supported; a runtime
value still takes precedence over an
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

## Phase 3 — Postman script compatibility

The existing opaque-origin sandbox and disposable worker remain the execution
boundary. A small `pm` facade is created inside each worker invocation. The trusted
panel sends only the active environment's variable values, scoped resolver values,
and (for post-response scripts) the actual HTTP response. It never sends raw
request auth credentials or extension/storage APIs. Script mutations return over
the existing MessagePort, are validated by the trusted panel, and are written to
environment-specific `chrome.storage.session` runtime rows. They are never written
to `chrome.storage.local` or sent to a Callio backend. The one-second worker and
two-second parent deadlines still apply. The older `context` API remains available.

Supported calls are `pm.environment.get/set/unset`, `pm.variables.get/set`,
`pm.response.json()/text()` with `code` and `status` after a response,
`pm.test(name, synchronousCallback)`, and `pm.expect(value).to.equal/eql/include`,
`.to.be.true/false/ok`, and `.to.have.property`. `get` returns resolved strings
or `undefined`; `set` accepts JSON-serializable values. `pm.variables.set` and
`pm.environment.set` both write active-environment runtime values. `unset` removes
the session runtime value; any saved environment/request/global definition remains.
Within an invocation, reads see its pending sets/unsets; on subsequent requests,
removed runtime overrides can reveal the saved definition again. Structured values
are serialized for storage and subsequent reads return resolved strings. The
boolean/truthiness assertions are function calls (`.to.be.true()`, `.false()`,
`.ok()`), unlike Chai's property assertions. `eql` compares JSON serialization;
it is not a complete Chai deep-equality implementation.
`pm.response.json()` parses the raw response text and reports malformed JSON.
Failed expectations become assertion results, separate from the HTTP response.
Unsupported `pm` members throw an explicit error. Async `pm.test` callbacks,
collection scripts, `pm.sendRequest`, and full Postman compatibility are unsupported.

Pre-request scripts run before interpolation, so their session values can fill
placeholders in the same request. The permission prompt still occurs synchronously
in the Send click handler for the entered host; pre scripts cannot change that host.
The current pre-script path checks the entered URL before interpolation and needs
a literal origin; host/base-URL placeholders can fail even if their saved variable
values are available. This is a known implementation limitation.
Browser acceptance remains pending, including CSP behavior and the two-request
Postman Echo token flow.

### Script Console

The disposable worker supplies script code with a local `console` facade. It
formats up to ten arguments per call, caps nesting and message length, and sends
bounded entries through the existing sandbox MessagePort before the script's final
result. The trusted panel tags each entry with the current run and script stage.
`console.clear()` clears that run's in-memory entries. Errors, timeouts and failed
assertions are shown in the Response Console tab; post-script errors do not remove
the received HTTP response. No console entry is persisted or sent to another
service. A script that explicitly logs a secret displays that value locally.

### Execution and variable flow

`entrypoints/sidepanel/main.tsx` owns Send orchestration. It captures the active
environment and guards concurrent sends. Host permission acquisition stays in
the user gesture path. When a pre script exists, `lib/client/scripts.ts` sends a
cloned request and scoped variable values to the worker. Returned request fields
and mutations are validated in the trusted panel; method and origin stay fixed.
Mutations are applied before `prepareRequest` interpolates URL, params, headers,
body, and auth. The existing HTTP executor receives that prepared snapshot.

Resolver precedence is `Runtime > Request > Environment > Global`, with temporary
request overrides in the Request scope. `pm.environment.get` reads environment/runtime
values; `pm.variables.get` reads the complete scoped view. Both setters use the same
environment runtime destination. The existing `context` API is preserved without
rewriting saved scripts. Generated values are persisted in `chrome.storage.session`
only; saved definitions and local script source are separate from those values.
Literal secrets embedded in saved source are not automatically removed.

The HTTP response and executed snapshot are stored before the post script runs.
The post worker receives actual response text/status and scoped values; its valid
updates are saved to session storage for subsequent requests. A failed `pm.test`
is captured without throwing out the HTTP response. An uncaught script error or
timeout rejects that invocation: its pending mutations and assertion-panel results
are not committed, but earlier streamed console output remains. Pre-script failure
stops HTTP; post-script failure leaves the received response inspectable. Pre-script
assertions currently are not returned to the assertion panel. Sensitivity for
script writes is derived from names, which can overwrite an existing explicit flag;
the values nevertheless remain session-only. These are recorded follow-up issues.

### Sandbox lifecycle and limits

`lib/sandbox.ts` uses a private MessageChannel with correlation IDs, console event
checks, a three-second connection deadline, and a two-second response deadline.
`public/sandbox.js` accepts connection setup from its parent only and creates a
fresh worker for each invocation, terminating it on completion or after one second.
Dynamic evaluation occurs only inside that worker. The manifest sandbox CSP denies
network/resource access except the bundled scripts and blob workers; privileged
extension pages retain the default MV3 CSP. Chrome enforcement still needs manual
verification. The sandbox receives values intentionally exposed by the script API,
not Chrome/storage handles or request auth configuration. An echoed response may
itself contain credentials.

Validation bounds variable count/value size and console formatting; this is not a
comprehensive memory/message exhaustion defense. A failed initial sandbox runner
promise currently stays cached until panel reload. Both limitations belong to the
next quality review rather than a claim of production security verification.

### Editors, persistence, and Extract retirement

`CodeEditor.tsx` wraps CodeMirror 6 for lightweight single-line fields and JSON/JS
editors. `variableExtension.ts` reuses the resolver for highlighting, inspection,
and completion. Local browser-compatible Prettier modules format on explicit
action; errors preserve input and reference comparisons reject formatting that
changes variable expressions. Editing, formatting, and completion never execute
scripts. JavaScript continues through the sandbox on Send.

Script source remains in optional `preScript`/`postScript` request fields, validated
by `storage.ts` and saved under the existing request ID/schema. Collapsible editors
change visibility only. Browser save/reopen, selection/undo, formatting, tooltip
refresh, and narrow-panel behavior still need acceptance checks.

Extract's UI and variable-writing execution are removed intentionally. Legacy rule
data is retained and displayed for deliberate migration to post scripts; sensitive
paths still support response masking. Do not reintroduce extraction execution or
overwrite existing scripts to conceal the migration limitation. The next stage is
Code Quality & Refactoring before any Phase 4 backend work.

# Development Progress

## Current Phase
Phase 2 and the bounded Phase 2.5 UI refinements are implementation-complete.
The phase is closed for development; Chrome acceptance verification remains pending.
Do not begin Phase 3 until the pending manual checks are reviewed.

## Completed
- Request Auth tab supports No Auth, Bearer Token, Basic Auth and API Key.
- One credential input per field accepts raw values or variable references.
  No hardcoded roles, seeded profiles or Manual/Variable selectors in the client.
- The existing resolver handles auth and all other request fields immediately
  before execution; placeholder whitespace is trimmed, undefined/circular variables
  produce errors, and unresolved auth placeholders cannot be sent.
- Generic Extract tab supports response dot paths, variable names, sensitivity,
  and Session scope. Successful JSON responses produce reusable runtime variables,
  including typed JSON values; extraction validates atomically before session writes.
- Preserved Runtime > Request > Environment > Global precedence and typed bodies.
- Raw request credentials and all extracted values stay in chrome.storage.session.
  Durable request auth stores only variable references; extraction values never
  enter local storage. Sensitive extracted values are masked in response/copy.
- Runtime values and raw auth credentials are isolated by environment. Session
  state survives panel closure, with immediate persistence on successful extraction.
- Compatibility migration preserves previous profile-backed request definitions,
  login extraction settings and available session credentials without role assumptions.
- Preserved Phase 1 editor/response/CRUD, permission prompts, cancellation/timeouts,
  existing environment management and isolated Phase 0 tools.
- No new dependencies, automated tests, backend, scripting or later-phase features.

## Decisions
- Generic request auth replaces reusable profile selection; previous profile metadata
  remains only for compatibility with old saved definitions.
- Local v1 requests gain optional auth and extraction configuration. Raw credential
  inputs are blanked at the persistence boundary; complete references are retained.
- Session credentials use environment/request tuple keys; runtime rows are grouped
  by environment, with sensitive values stored under scope/row-ID session keys.
- Session-only extraction uses own-property dot paths and successful JSON responses;
  failed extraction leaves existing variables intact and shows a useful error.
- Save settings, request Save and Send persist settings/session edits. Request Save
  persists sanitized request definitions; successful extraction saves values at once.
- `ROADMAP.md` records Phase 2 as implementation-complete with manual acceptance
  pending; Phase 3 and later phases remain unstarted.

## Validation — 2026-10-21
- `npm run typecheck`: passed.
- `npm run build`: passed.
- `git diff --check`: passed.
- No automated tests were added or run. Chrome acceptance is not yet verified.
- Manual checklist updated in `docs/PHASE2_VALIDATION.md`.

## Known limitations
- Unmarked arbitrary secrets in ordinary request text still require explicit
  Sensitive flags. Raw/sensitive body text is omitted on save; use JSON templates.
- Concurrent panel editing/storage merging is unsupported.
- JSON paths support simple dot-separated property names and numeric array indices;
  no JSONPath expressions, scripts, refresh flows or automatic login execution.
- JWT expiry parsing is advisory, not signature verification. Cookies/redirects
  remain unsupported; Phase 1 body/response-size limitations remain unchanged.
- Legacy migration appears in memory until each request is saved. Auto-generated
  legacy token variable names can be replaced with user-chosen names in Extract/Auth.

## Next Steps
Run the Phase 2 and sidebar Chrome manual checklists, record results, and resolve any
acceptance defects before scoping Phase 3. Do not begin Phase 3 in this handoff.

## Saved Requests — Unified Creation Menu
- Added a single + icon menu with HTTP Request and Folder choices, keyboard menu
  navigation, Escape/outside dismissal and focus handling.
- Added persisted nested folders, selection-based creation, immediate inline naming,
  rename and expand/collapse. The later Sidebar UX refinement below replaces
  promotion-on-delete with confirmed subtree deletion.
- Added folder placement metadata and move persistence; the later editor refinement
  removed the redundant Move to field after drag-and-drop became the primary UI.
- Added `type: 'http'` and folder placement with backward-compatible loading;
  existing request IDs, auth/session references and editor functionality remain.
- Validation: `npm run typecheck`, `npm run build`, and `git diff --check` passed.
- Manual browser verification pending: create root/nested folders; rename with
  Enter, blur and Escape; create/save requests at root and within selected folders;
  move requests between folders; cancel/confirm folder deletion per the updated Sidebar UX checklist; reopen the panel and confirm IDs, folder placement and auth.
  Check menu keyboard arrows, Enter/Space, Tab, Escape and outside-click dismissal
  at narrow panel widths. No automated tests or additional protocols were added.


## Sidebar UX Refinement
- Centered the single + icon and retained HTTP Request/Folder creation, including
  selected-folder destinations and immediate inline folder naming.
- Shared accessible creation/context menus with the requested folder/request action
  order, separators, inline rename, definition-only duplication and confirmed delete.
- Ellipsis controls keep fixed layout space and reveal via CSS hover/focus/selection/
  open-menu states; touch/no-hover devices show them continuously.
- Recursive folder duplication regenerates folder/request/row IDs and preserves the
  copied hierarchy. It does not read or clone runtime/session credentials or results.
- Folder deletion now removes the entire subtree and contained requests after a
  confirmation showing counts. Open deleted requests reset safely; moves/renames
  preserve unrelated unsaved editor fields.
- Native request-to-folder dragging highlights targets, supports collapsed folders,
  persists through existing move storage. The request editor no longer shows a Move
  to selector; keyboard-only folder moving is a known accessibility limitation.
- Copy link creates installation-local extension page URLs with request/folder hashes.
  Initial load/hash navigation selects items and expands ancestors; no automatic HTTP,
  backend sharing or cross-user/device availability is implied.
- Validation: TypeScript typecheck, production build and `git diff --check` passed.
- Browser interaction/clipboard/drag checks remain pending; see `SIDEBAR_VALIDATION.md`.
- Limitations: local links require this extension installation and saved data; sidebar
  writes assume one panel/page at a time. Dragging is request-to-folder only.
- No automated tests/frameworks, auth/resolver changes, new protocols or Phase 3 work.
- Next step: run the manual sidebar checklist. Stop after this refinement.


## Simplified Folder Navigation
- Folder icon/name now form one expand/collapse button, using folder/folder-open
  SVG icons and native Enter/Space behavior with `aria-expanded`.
- Removed the separate chevron and visible Root control. Top-level items render
  directly under Saved Requests; header + creates at the top level and folder
  context Add actions create inside that folder.
- Kept expansion independent of the open request. Context actions, inline rename,
  local links, drop targets and existing persistence remain intact.
- Validation: typecheck, production build and `git diff --check` passed. No tests added.
- Manual browser verification pending: click folder icon/name and use Enter/Space;
  verify inline children, unchanged request selection, menu actions without toggling,
  dropping onto collapsed folders, and top-level/nested creation. Stop here.

## Request Editor Header — Phase 2.5
- Replaced redundant title/name field with a globe icon, complete ancestor-folder
  breadcrumbs and prominent inline-editable request name. No Root breadcrumb;
  long paths truncate with a full-path tooltip.
- Inline naming selects the existing text, confirms on Enter/valid blur, cancels on
  Escape, and prevents blank names. Saved renames use existing metadata persistence
  and synchronize the sidebar without saving unrelated editor changes. Draft naming
  keeps its existing ID and does not create a saved request until Save.
- Removed header Delete; sidebar contextual deletion remains. Added a labeled local
  Copy Link icon beside Save, disabled with an explanation until the request is saved.
- Existing Save, folder association, tabs, execution and authentication remain intact.
- Validation: typechecking, production build and diff checks passed; no tests added.
- Manual checks pending: root/nested/long breadcrumbs; rename Enter/Escape/blur and
  blanks; saved/sidebar synchronization with dirty edits; draft naming then Save;
  disabled draft Copy Link and working saved links; header layout at narrow widths.
- Stop after this Phase 2.5 refinement. No Phase 3 work performed.


## Request Variables Panel
- Replaced separate request/runtime editors with a two-column Name/Value table.
  Rows deduplicate request, active-environment, existing global and runtime variables;
  only placeholder references add missing rows, never individual HTTP fields.
- Source labels sit below names, unresolved/circular references are indicated, and
  sensitive inputs are masked. Auth and sensitive-header/body references are masked too.
- Edits create session-only request/environment-specific overrides; Reset restores
  the source. Overrides belong to Request scope, so Runtime precedence remains intact.
  Existing environment/global definitions and saved request variables are unchanged.
- Removed global management UI while retaining existing global data/resolution. No
  Phase 3 scripts or new snippet functionality added; snippet code was not changed.
- Typecheck, production build and diff checks passed. No automated tests added.
- Manual checks pending: repeated/whitespace placeholders across request/auth fields,
  source labels and missing values; temporary edits/reset without environment changes;
  masked secrets absent from local storage; runtime/extracted values taking precedence;
  request/environment isolation and existing HTTP/body/auth execution.

## Request Header and Right Toolbar Fixes
- Investigation: no right toolbar or cURL component existed in the checked-out
  source. Variables was mounted only as a request tab; this was a missing feature,
  not a CSS clipping/hidden-state issue. Earlier progress did not establish a
  completed inspector/snippet implementation.
- Removed percentage-width/growing breadcrumb items. Breadcrumb content now stays
  adjacent and left-aligned with truncation; actions are ordered Save, Copy Link.
- Added RequestTools, explicitly imported/mounted in the real request editor.
  A reserved right-edge rail always renders vertically stacked Variables and
  Code Snippet buttons. A single active-panel state switches or closes the panel.
  Panels render below the editor content at narrow widths, within its bounds.
- Reused the variable table for request/active-environment definitions and missing
  references. Unrelated globals/runtime values are not listed; existing resolution,
  runtime precedence and masking remain. No global manager or ordinary HTTP-field rows.
- Added local cURL preview using current request preparation (method, resolved URL/
  query, enabled headers, configured auth and applicable body). Secrets are redacted
  before shell quoting; Copy copies the displayed redacted snippet. Preparation
  does not call permissions, transport, fetch or request execution.
- Validation: typechecking, production build and `git diff --check` passed. Inspected
  main editor mount, button handlers, single-panel state, right-edge reserved styles,
  and generated sidepanel HTML/bundle references. No automated tests were added.
- Browser interaction was unavailable: actual toolbar visibility, click toggling,
  clipboard, narrow-width overflow and current-data rendering still require manual
  Chrome verification. These checks are NOT claimed as passed.
- Manual: reload the built extension, open the API client, confirm right-edge icons;
  toggle each on/off and switch directly between them; edit/navigate requests and
  switch environments; inspect variable sources/masking and cURL method/query/auth/
  body updates; copy a snippet and verify secrets absent. Try narrow/wide panel
  widths, long breadcrumbs, keyboard focus, and unsaved inline naming with Save.
- No backend, new dependencies, protocol expansion, persistence changes or Phase 3.


## Independent Right Toolbar and Drawers
- Moved RequestTools to wrap the request workspace, with editor, toolbar and drawer
  as layout siblings. Tool content no longer sits underneath the request form.
- Editor and drawer have independent vertical scrolling. The fixed-width toolbar
  remains outside editor scrolling and keeps active-tool highlighting and tooltips.
- At workspace widths of at least 840px, the 360px drawer occupies a third grid
  column beside editor/toolbar. Narrower workspaces overlay the drawer to the left
  of the accessible toolbar, within workspace bounds, without a route/modal change.
- One active-tool state preserves switching/tab changes; active icon, X and Escape
  close the drawer and restore toolbar focus. Open contextual menus/handled Escape
  events retain their own keyboard behavior.
- Reused the variable table, overrides, resolver and cURL generator unchanged.
- Typecheck, production build and diff checks passed; no automated tests added.
- Browser verification unavailable. Manual checks still required: toggle each tool,
  switch tools, close via active icon/X/Escape, change request tabs, independently
  scroll editor/drawer, resize wide/narrow with no horizontal overflow, edit masked
  variable overrides, and copy redacted cURL reflecting current request data.
- UI layout refinement only. Stop here; no Phase 3 work.


## Docked and Resizable Right Panel
- Workspace widths >=720px dock the active drawer in its own grid column, leaving
  both editor and panel interactive. Narrower layouts retain the toolbar-accessible
  overlay. ResizeObserver follows available workspace size, not browser width alone.
- Added a pointer-captured divider plus keyboard Left/Right, Home/End and Shift steps.
  Width is clamped to 260–600px while reserving at least 320px for the editor.
  Preferred width persists in local storage under `callio:drawer-width:v1`; resizing
  the window clamps the rendered width without overwriting the saved preference.
- Independent scrolling, tool toggling, X/Escape close and active styling remain.
  Copy cURL and Reset override now use accessible, titled icon buttons.
- Resolver, overrides, cURL generation, secret masking and request execution unchanged.
- Typechecking, production build and diff checks passed. No automated tests added.
- Browser validation unavailable: manually edit Body while Variables is docked, edit
  variable overrides, independently scroll both areas, drag/keyboard-resize to limits,
  reopen to confirm preferred width, narrow/widen the workspace, and verify toolbar
  toggling, X/Escape close and redacted snippet Copy. Visual checks remain pending.
- Stop after this UI refinement; no Phase 3 or additional features.

## Corrected Docking and Resizable/Collapsible Left Sidebar
- Investigation: the right drawer used an absolute-positioned fallback below a hard
  720px inner-workspace threshold. Sidebar width and main padding reduced that measured
  width, unnecessarily activating overlay mode. Toolbar also preceded the drawer.
- The dock decision now uses the actual editor workspace and the sum of minimum
  widths: editor 320 + divider 6 + drawer 260 + toolbar 40 = 626px. Docked columns
  are editor, divider, drawer, toolbar; only genuinely insufficient width overlays.
- Added WorkspaceLayout around the saved tree and editor workspace. Left sidebar
  supports pointer-captured/keyboard resizing, 180–420px bounds with editor space
  reserved, drag feedback and local preferred-width persistence.
- Collapse/Expand controls persist sidebar state under `callio:workspace-layout:v1`.
  The sidebar/tree remains mounted while hidden, preserving folder state/selection
  and scroll where supported. Restoring uses the preferred width, clamped to fit.
- Narrow layouts stack the expanded sidebar above the editor; collapsing releases
  that space. Right drawer retains independent scrolling, saved width, toggling,
  X/Escape close and accessible toolbar at the far right.
- Resolver, cURL generator, HTTP execution, saved data and request drag/drop unchanged.
- Typecheck, production build and diff checks passed. No automated tests added.
- Chrome interaction/visual verification unavailable. Still manually verify all four
  sidebar/drawer combinations; edit Body while changing Variables when docked; resize
  both dividers to bounds with mouse/keyboard; collapse/restore and reopen to confirm
  preferences; check independent scrolling, narrow layouts and folder drag/drop.
- Actual visual acceptance remains pending. Stop after this refinement; no Phase 3.

## Final Workspace Layout Refinement
- Moved the compact PanelLeftClose icon into Saved Requests immediately before +,
  centered with the title; collapsed mode displays a narrow PanelLeftOpen rail.
  Existing sidebar state, resizers, local preferences and mounted tree are retained.
- Moved the sole environment selector above Saved Requests, with New Environment
  and View/Edit Variables controls. Environment management and variable editing open
  in the central editor; the later refinements removed the clear-session UI.
  Removed the large environment card from the central editor.
- Fresh sidebar width is now 260px; right drawer default remains 360px. Persisted
  user widths still win, with existing available-space bounds and independent scroll.
- Compacted the Callio header and removed Phase 0 tools from the normal application
  render path. Technical spike source files remain intact.
- Data investigation: request/folder storage keys and persistence implementation were
  not changed; no data was cleared, reset or newly migrated by this refinement.
  Running Chrome profile storage is inaccessible in this session, so existing local
  records and any actual loss could not be confirmed. The combined startup loader
  may fail before populating the tree; loading now shows an ellipsis count instead
  of a misleading zero. Existing storage/load errors remain visible in the editor.
- Validation: typechecking, production build and diff checks passed. No tests added.
- Browser verification pending: collapse/header icon alignment; sidebar restoration;
  environment creation/edit/delete/selection and request resolution; saved width
  restoration; docked/overlay resize and scrolling; existing local requests/folders
  after reopening. Confirm keys `callio:requests:v1` and `callio:folders:v1` in the
  extension DevTools Application storage without clearing data.
- Stop here. No Phase 3, executor, authentication, resolver or drag/drop changes.

## Environment Management UX Refactoring
- Sidebar now contains only the Environment title, compact selector (including New
  Environment), and an edit-variables icon. Removed the expanded sidebar form.
- Reused SidebarMenu in the central editor for Rename/Duplicate/Delete; deletion is
  disabled for the only remaining environment. Definitions duplicate with fresh IDs,
  non-sensitive values only, and unique Copy names; no session values are copied.
- Added a central EnvironmentEditor with inline name, Save/Close, default selection,
  a two-column Name/Value table, add/remove rows, sensitivity and reveal controls.
  Environment/variable names validate empty/invalid/duplicate values before Save.
- Draft definitions and secret edits stay separate until Save. Existing IDs are kept
  for edited variables; sensitive values write only to the session variable map.
  Delete confirmation clears that environment's session records and repairs active/
  default references while protecting the last environment.
- HTTP editor/tools remain mounted but hidden during environment editing; saved-tree
  navigation is disabled until close to protect the prior HTTP request and unsaved
  content. Sidebar resizing/collapse remain available. Closing/replacing a dirty
  environment editor prompts before discarding. Right tools are not duplicated.
- Existing interpolation, precedence, HTTP executor and cURL generator are unchanged.
- Typecheck, production build and diff checks passed. No automated tests added.
- Browser acceptance remains pending: create/switch/rename/duplicate/delete; reject
  duplicate names/invalid variable keys; save and reopen non-sensitive and sensitive
  values; reveal/hide; cancel/confirm dirty Close; restore dirty HTTP Body/Auth/tab
  state; confirm resizers and drawers still work after returning to request editing.
- Stop after this environment UX refactoring. No Phase 3 features implemented.

## Compact Environment Variables Table
- Removed per-row Enabled/Sensitive checkboxes; environment rows are enabled by
  default in the editor and saved as enabled, without changing resolver logic.
- Added lock and reveal controls overlaid at the right of Value, preserving
  session-only secret storage and masking behavior. Recognized names stay protected.
- Trash appears on row hover/focus-within (always available on no-hover devices),
  with fixed reserved space. Reveal and sensitivity controls share the input line.
- Add variable remains below the two-column table. The Clear session secrets button
  was removed; internal cleanup and session-only storage remain unchanged. Closing
  or switching environments does not automatically clear secrets.
- Typecheck, production build and diff checks passed; browser visual checks pending.
  No automated tests, execution changes or Phase 3 features added.

## Environment Default Menu Refinement
- Removed the Default environment checkbox from the Environment Editor and moved
  the action to the existing header menu, before Rename/Duplicate/Delete.
- The current default is shown as a disabled checked item. Other saved environments
  can be made default immediately through existing context persistence, which keeps
  exactly one default ID and updates the sidebar selector indicator through state.
- Saving variables and duplicating environments preserve the current default. The
  existing last-environment deletion guard and default repair behavior are unchanged.
- No resolver, request execution, storage model or Phase 3 behavior changed.
- Typecheck, production build and diff checks passed; browser interaction remains
  pending. No automated tests were added.

## Phase 2 / 2.5 Closure Handoff — 2026-10-21

### Current implementation status
- Development for Phase 2 and its Phase 2.5 UI refinements is complete. Generic
  auth/resolution/extraction, the saved tree, environment editor, request tools, and
  workspace layout are integrated in the production side panel.
- No Phase 3 scripting, backend, public sharing, additional request protocols, or
  global-variable management UI was implemented. No automated tests were created.
- Persistent definitions use versioned `chrome.storage.local` keys. Secrets, raw
  credentials, extracted values, and temporary overrides remain session-only.

### Completed features
- No Auth, Bearer, Basic, and API Key configuration with interpolation in auth and
  every request field; Runtime > Request > Environment > Global precedence.
- Generic response extraction into environment-isolated runtime variables, including
  nested paths, typed JSON values, atomic validation, and secret masking.
- Nested saved-request folders with unified creation, inline naming, context actions,
  recursive duplication/deletion, local deep links, and request drag-and-drop.
- Request breadcrumbs and inline naming; Save/Copy Link header actions; sidebar-only
  deletion; folder association preserved across request edits and saves.
- Variables and redacted cURL tools in a docked/resizable drawer with narrow overlay
  fallback; resizable/collapsible sidebar with locally persisted preferences.
- Central environment editing with compact variables, session-only secrets, inline
  sensitive/reveal controls, and default/rename/duplicate/delete header actions.

### Pending tasks and manual verification
- Run `PHASE2_VALIDATION.md` and `SIDEBAR_VALIDATION.md` in Chrome using synthetic
  credentials. Record actual results; typecheck/build do not prove browser behavior.
- Verify auth interpolation and storage isolation, extraction errors and atomicity,
  environment switching/default indicators, masking/reveal, and persistence across
  panel close versus browser restart or extension reload.
- Verify request/folder preservation and IDs, tree operations, menu keyboard behavior,
  drag/drop onto collapsed folders, local links, clipboard errors, breadcrumbs,
  inline naming, and unsaved-change confirmations.
- Verify all left/right panel combinations, resize bounds/preferences, independent
  scrolling, docked/overlay behavior, narrow widths, Variables overrides, and redacted
  cURL output. Chrome profile storage was unavailable in this coding session, so the
  earlier report of zero saved requests could not be confirmed as data loss.

### Known issues and limitations
- Request-to-folder movement is drag/drop only after removal of the editor selector;
  there is no dedicated keyboard/touch move command. Folder reorder/move is unsupported.
- Concurrent extension pages do not merge writes. Local links require the same
  extension installation/profile; there is no backend or cross-device sharing.
- Clear-session cleanup remains internal with no UI action. Session data intentionally
  disappears on browser restart or extension reload but survives panel close.
- Redaction of unmarked free text is heuristic. Extraction supports simple own-property
  dot paths, without JSONPath, scripting, refresh flows, or OAuth.
- Browser visual/interaction acceptance remains pending. No automated tests exist by
  project policy, so no claim is made that these manual checks passed.

### Recommended next steps for the next Copilot session
1. Load `apps/extension/.output/chrome-mv3` unpacked and execute both manual checklists,
   updating them with pass/fail evidence.
2. Fix only confirmed Phase 2 acceptance defects, rerun typecheck/build, and update
   this handoff. Preserve existing storage keys and the local/session secret boundary.
3. After acceptance is recorded, define the bounded Phase 3 API and threat model.
   Treat the retained Phase 0 script spike as feasibility code, not a production API.

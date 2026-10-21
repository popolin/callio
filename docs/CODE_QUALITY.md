# Code quality baseline — 2026-10-21

The workspace uses ESLint flat config with `@eslint/js`, type-aware `typescript-eslint` recommended and stylistic rules, React Hooks recommended rules for side panel components, and `eslint-config-prettier`. The existing type-alias convention is retained. Generated WXT/build output, dependencies, and the copied sandbox script are excluded from linting and formatting. Prettier runs over maintained app source and configuration through the root `format` and `format:check` scripts; documentation and the lockfile are outside that formatting command.

Type-aware linting exposed untrusted storage, runtime message, sandbox message, and script result reads. Those boundaries now check unknown values before accessing fields. The old Phase 0 button explicitly discards its async handler result. No persistence keys, request preparation, authentication precedence, or sandbox protocol were changed.

## Gates

- `npm run format`: passed.
- `npm run lint -- --max-warnings 0`: passed with zero warnings and zero errors.
- `npm run typecheck`: passed.
- `npm run build`: passed for Chrome MV3.
- `git diff --check`: passed.

No automated tests were added, per project policy. Browser acceptance in the existing validation documents remains pending.

## Remaining lint findings

None. The six React Hook dependency warnings were resolved by including the referenced values and stabilizing callbacks where needed. The recursive `SavedRequests` tree retains a file-scoped exception to `react-hooks/refs`: its refs are read inside event handlers and ref callbacks created by the tree builder, not while deriving rendered output.

## Prioritized cleanup pass

1. **High — split `main.tsx` (about 960 lines).** It coordinates request editing, environment persistence, saved tree mutations, deep links, execution, scripting, and rendering. Extract workflow hooks or controllers by responsibility so storage and send behavior can be reviewed independently of JSX. This also enables stable effect callbacks.
2. **High — separate request execution orchestration from UI.** `main.tsx` owns permission acquisition, request preparation, script invocation, HTTP execution, extraction, and response state. Keep permission acquisition in the user gesture path, but move the remaining sequence into a typed application service with explicit inputs and outputs.
3. **Medium — consolidate validation of persisted and sandbox data.** `context.ts`, `storage.ts`, and `scripts.ts` each validate row-shaped unknown values. Share narrowly scoped guards for common domain shapes; retain schema/version-specific checks at each storage boundary. This reduces drift without changing stored formats.
4. **Medium — clarify persistence transaction boundaries.** Request, folder, context, and session writes are split among modules and UI handlers. Document or centralize coordinated writes and failure handling, especially folder duplication/deletion and environment edits. Preserve current storage keys and migration behavior.
5. **Medium — reduce `SavedRequests.tsx` responsibility.** The component combines tree rendering, drag/drop, menus, rename, duplication, navigation, and focus restoration. Move tree operations and interaction state into smaller units while keeping keyboard and focus behavior intact.
6. **Low — place shared domain types beside their owners.** Some UI props repeat domain callback and editor state shapes. Reuse domain types from `lib/client` where they represent persisted or execution data; keep view-only types in components.

This is a review only. Structural refactoring and new product work are deferred.

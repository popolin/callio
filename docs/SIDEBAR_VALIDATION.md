# Sidebar refinement manual verification

Not yet executed in Chrome. Load `apps/extension/.output/chrome-mv3` after building.
Use synthetic requests and credentials; inspect existing IDs before and after.

1. Check the compact + is centered at narrow/wide panel widths. Open it with mouse,
   Enter/Space and ArrowDown; navigate with arrows/Home/End, activate with Enter,
   dismiss with Escape, Tab and outside click. Confirm only HTTP Request and Folder.
2. Create root and nested folders. New folders immediately accept inline names.
   Enter/blur saves a nonempty name, Escape cancels, and blank names never persist.
   Click a folder icon/name or press Enter/Space to toggle inline children. Confirm
   there is no chevron or visible Root item, and the open request stays selected.
   Header + creates top-level items; folder context Add actions create nested items.
   Check existing IDs and relationships remain intact.
3. Folder and request rows must reserve ellipsis space without shifting labels.
   Hover anywhere over a row; focus it with Tab; select it; open its menu. Verify
   action visibility in each state and with no-hover/touch emulation. Every control
   must have a meaningful accessible label. Opening an ellipsis must not open/select
   its row or discard editor changes. Repeat menu keyboard checks from step 1.
4. Check folder action order: Add request, Add folder, separator, Rename, Duplicate,
   Delete, separator, Copy link. Context Add actions must use that folder even if a
   different folder is selected. Nested folders and creation must persist on reopen.
5. Check request action order: Copy link, separator, Rename, Duplicate, Delete.
   Rename a closed request inline; its ID and definition must remain. Rename/move an
   open request with other unsaved editor changes; those edits must remain unsaved.
6. Duplicate a saved request and a folder with multiple nested folders/requests.
   Verify Copy naming, complete definitions, hierarchy and fresh folder/request/row
   IDs. Duplicated raw auth and sensitive request-variable values must be missing;
   existing global/environment/session variable references remain references, but
   their values must never be copied into local definitions. No response is copied.
7. Cancel folder deletion and confirm nothing changes. Then confirm deletion of a
   synthetic subtree; confirm counts, no orphan folders/requests, and safe handling
   when the selected folder or currently edited request is deleted. Cancel/confirm
   request deletion too. Deletion confirmations warn about discarding affected edits.
8. Drag a root request into an expanded folder, between folders, and onto a collapsed
   folder. Verify drag source indication, target highlight, no accidental opening,
   unchanged ID/definition and persisted placement after reopening. Cancel a drag
   and try external text, files and folders: invalid drops must not change data.
   There is no Move to selector. Record keyboard/touch request moving as a known
   limitation rather than expecting a second movement control.
9. Copy folder/request links, paste each into this Chrome installation's address bar,
   and open. The extension page must select the item and reveal its ancestors without
   sending HTTP. Try hash navigation in that page, including a dirty request editor
   and busy request. A missing/deleted ID must show a clear local-link error. Verify
   clipboard denial reports an error. These links are not cross-device sharing.
10. Check menu positions near viewport edges and in scrolled/deeply nested folders.
    Menus must remain visible and usable without clipping. Repeat Phase 1/2 editor,
    Save, Send, cancellation and session isolation checks after sidebar operations.

No automated tests were created or run. Browser behavior is not established by
TypeScript/build validation alone. Multiple simultaneous panel/page edits remain
unsupported; copied links can open the extension client as a tab.

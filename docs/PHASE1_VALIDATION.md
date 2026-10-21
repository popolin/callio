# Phase 1 manual validation

Status: pending in Chrome. Use synthetic data only. No automated tests added.

1. Run `npm run typecheck` and `npm run build`. Load or reload
   `apps/extension/.output/chrome-mv3` at `chrome://extensions` in Chrome 116+.
   Open Callio from the toolbar. Check a narrow panel and a wider panel for
   scrolling, readable controls, and absence of horizontal page overflow.
2. Click **New**. Name it `Echo JSON`, choose POST, and enter
   `https://postman-echo.com/post`. Add Params `sample=callio` and Headers
   `X-Callio-Sample=phase-1`. Add a disabled parameter and header as well.
3. Choose Body → JSON; enter `{"message":"Hello from Callio","count":1}`.
   Send. Expect 200, elapsed milliseconds, body byte size, formatted JSON,
   echoed query/header/body, and absence of disabled rows. Inspect response
   Headers and Copy; paste into a local editor to check the copied view.
4. Save, close the panel, reopen it, and open `Echo JSON`. Send again. Edit its
   name or a parameter, save, reopen, and confirm the update. Use New with an
   unsaved edit to check the discard confirmation. Delete a saved request;
   cancel once, then confirm. Reopen to check it remains deleted.
5. Switch to GET at `https://postman-echo.com/get?source=url`; add another query
   row. Expect both URL and row params. Exercise HEAD (empty body), OPTIONS,
   PUT `/put`, PATCH `/patch`, DELETE `/delete`, and raw text POST `/post`.
   GET/HEAD must omit any configured body. Use None to send without a body.
6. Call `https://postman-echo.com/status/404`. Expect an inspectable HTTP 404,
   not a network error. Try malformed JSON, an invalid URL, an unsupported URL
   scheme, and a disconnected network; expect clear errors and a reusable Send.
7. Send `https://postman-echo.com/delay/10`, cancel, and send again to check recovery.
   Use a controlled endpoint taking over 30 seconds for the timeout message.
   A malformed JSON response from a controlled endpoint should show a warning
   and its text rather than discarding the response.
8. Send to a synthetic endpoint on another host. Deny Chrome's permission prompt;
   expect a visible permission error and no fetch. Retry and allow the host.
   Inspect extension site access: only selected hosts should have new grants.
   Verify a localhost/127.0.0.1 endpoint remains callable. A redirect should fail
   with guidance to enter its final URL.
9. Add `Authorization=Bearer synthetic-phase1-secret`, `api_key=synthetic-key`
   as a query row, and JSON `{"password":"synthetic-password","message":"safe"}`.
   Add a custom header marked Sensitive. Send to Echo; inspect Body, Headers,
   and copied text for redaction. Save and inspect chrome.storage.local in
   side-panel DevTools: recognizable/marked secret values must be absent,
   replaced by placeholders. No response body/history should be persisted.
   Reopen and verify Send rejects placeholders until they are replaced.
10. Save raw text and a JSON body marked Sensitive; reopen and confirm their body
    text was omitted with the save notice explaining this. Check ordinary JSON
    content survives saving. Do not use actual credentials for this check.
11. Open **Phase 0 tools** and follow PHASE0_VALIDATION.md for the retained script
    runtime and session-token flow. Verify GitHub's existing open button still
    opens the panel.

Record Chrome version, OS, completed steps, and any console/CSP errors in
PROGRESS.md. Typecheck/build alone do not establish these acceptance results.

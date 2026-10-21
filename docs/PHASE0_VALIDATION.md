# Phase 0 validation

Use Node 22.6+ (validated here with Node 24.13.0). All data is synthetic.

## Automated checks

```sh
npm run typecheck
npm run build
```

Automated tests are deferred at the user’s request. Validate the spike manually
using the synthetic endpoint and Chrome checklist below.

## Chrome smoke test — pending

1. Run `npm run build`. The spike sends a JSON POST to
   `https://postman-echo.com/post`; internet access is required. No local mock
   server is needed. Postman Echo echoes synthetic tokens without authenticating them.
2. In Chrome 116+, load `apps/extension/.output/chrome-mv3` as an unpacked
   extension at `chrome://extensions`. Verify no manifest/service-worker errors.
3. Click the toolbar action. Expect a React side panel titled “Callio · Phase 0”,
   without a popup. Click “Run pre → HTTP → post”.
4. Expect status 200 and all `assertions` true. In `body.json`, expect
   `message: "Hello from Callio"` and `role: "admin"`. In `body.headers`, expect
   `authorization: Bearer synthetic-admin`, custom `phase-0`, pre `pre-request`.
   Select Customer and repeat; expect `customer` / `Bearer synthetic-customer`.
   Switch back to Admin and verify its token remains independent.
5. Inspect `chrome.storage.session` from the side-panel DevTools. Expect the two
   `phase0:local:*` keys. Inspect the network request to confirm Authorization and
   both custom headers arrived at Postman Echo.
6. In side-panel DevTools, use the iframe directly for sandbox checks:

   ```js
   const channel = new MessageChannel();
   channel.port1.onmessage = event => console.log(event.data);
   document.querySelector('iframe').contentWindow.postMessage(
     'callio:connect', '*', [channel.port2]);
   // After {ready: true}:
   channel.port1.postMessage({id: 'isolation', script:
     'return { chrome: typeof chrome, parent: typeof parent, document: typeof document }', context: {}});
   // All three should be "undefined" in the worker.
   channel.port1.postMessage({id: 'network', script:
     'await fetch("http://127.0.0.1:4317/echo"); return true', context: {}});
   // Expect an error from CSP; no request should reach the mock.
   channel.port1.postMessage({id: 'timeout', script: 'while (true) {}', context: {}});
   // Expect Script timed out, and the panel must remain responsive.
   ```

7. Visit an accessible GitHub PR, e.g. `https://github.com/octocat/Hello-World/pull/1`.
   Reload the page after loading/reloading the extension. Click “Open Callio spike”.
   Expect the side panel to open without user-gesture errors. Check a non-PR page
   for absence of the button. GitHub soft navigation is not implemented in this spike;
   use a full page load for the check.
8. Disconnect internet access and run again. Expect a visible error and an enabled Run button.

Record the Chrome version, OS, results, and any console/CSP errors in PROGRESS.md.
No live credentials or production API endpoints are needed.

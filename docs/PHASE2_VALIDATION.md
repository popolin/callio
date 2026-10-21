# Phase 2 refinement manual verification

Historical checklist: the Extract tab and automatic extraction path were retired
in Phase 3. Saved legacy rules are retained and described in the Scripts tab.

Browser checks are pending. Use synthetic credentials. Load the production build
from `apps/extension/.output/chrome-mv3` as an unpacked extension.

1. Create Local and Development environments, set different `base_url` values, and
   Save settings. Save a request using `{{ base_url }}`. Switch environments and
   send it; confirm endpoint selection without changing the saved template.
2. Open Auth. Confirm No Auth, Bearer Token, Basic Auth and API Key, with no roles,
   profile selector or Manual/Variable toggle. For Bearer, enter a synthetic raw
   token, Save, close/reopen the panel and reopen the saved request. Verify reuse
   within the environment and inspect local/session storage: raw credentials must
   appear only in `callio:session:v1`. Switching environment must require new raw
   credentials. Basic username/password and API Key header/query must behave alike.
3. Configure a login request (No Auth) returning `{"access_token":"example-token"}`.
   In Extract set path `access_token`, name `admin_token`, Sensitive checked and
   Scope Session. Save and Send. In another request choose Bearer Token, enter
   `{{ admin_token }}` in Token and Send. Repeat with `{{admin_token}}`. Verify the
   resolved Authorization header using synthetic traffic and confirm both forms
   work. Displayed/copied response data must mask the extracted token.
4. Repeat with `data.access_token`, a custom response key and custom variable name,
   a non-auth value such as an ID, and numeric/boolean/object/array/null JSON values.
   Reuse variables in URL, query, headers, bodies, Basic fields and API Key fields.
   Whole placeholders in JSON strings should preserve JSON types.
5. Define the same name in global, environment, request and runtime scopes. Confirm
   Runtime > Request > Environment > Global. Disable/remove higher values to check
   fallback. Undefined/circular names and malformed auth placeholders must fail
   before network execution; no unresolved placeholder may reach Authorization.
6. Try missing response paths, invalid/non-JSON bodies, non-2xx responses and multiple
   rules with one invalid rule. Expect useful errors, inspectable HTTP responses,
   and no partially updated variables. Existing values remain on failed extraction.
7. Switch environments and confirm extracted tokens do not cross environments.
   Close/reopen the panel: session variables should remain. There is currently no
   Clear session secrets UI; do not infer cleanup from closing or switching.
   Fully quit/restart Chrome: definitions remain but session credentials/variables
   disappear. Extension reload also clears session storage, so use panel close/open
   rather than reload when checking session persistence.
8. With existing Phase 2 data, open a previous profile-backed request and login
   request. Verify generic auth and auto-generated legacy extraction configuration,
   Save, and reopen. Older Phase 1 requests must still load unchanged. Missing legacy
   profile metadata should show an error until an explicit auth type is chosen.
9. Repeat Phase 1 request CRUD, cancel, host permission denial, body/response/copy,
   and retained Phase 0 checks. No automated browser tests were executed.

Save settings saves manager edits. Request Save stores sanitized definitions and
session edits; Send saves settings/session inputs before execution. Extraction saves
session variables immediately, with no separate login flow or script execution.

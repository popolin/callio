---
description: Guidelines for Callio Chrome Extension
applyTo: "apps/extension/**"
---

# Chrome Extension Guidelines

- Use React, TypeScript, WXT and Manifest V3.
- Keep components small and reusable.
- Follow existing UI patterns and styling.
- Use chrome.storage.local for non-sensitive data.
- Use chrome.storage.session for secrets and tokens.
- Never expose credentials in logs.
- Execute HTTP requests locally.
- Preserve backward compatibility with saved data.
- Avoid unnecessary dependencies and abstractions.
- Do not create automated tests unless requested.
- Run typechecking and build after changes.
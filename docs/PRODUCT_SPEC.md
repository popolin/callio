# Callio — Product Specification

**Version:** 0.1  
**Status:** Initial Development

## 1. Product Overview

Callio is a lightweight, privacy-first API client for developers and engineering teams.

Inspired by tools like Postman and Bruno, Callio focuses on making API requests easy to create, organize, execute, automate, and share.

Its main differentiators are:

- Chrome Extension with a native browser experience.
- Shared and personal API collections.
- API requests associated with GitHub Pull Requests.
- Reusable authentication profiles.
- Global, environment, collection, and request variables.
- Pre-request and post-request JavaScript scripting.
- Local execution without proxying API traffic through our backend.
- Postman interoperability and cURL import/export.

Callio is a general-purpose API client. GitHub Pull Request integration is an additional feature, not the sole purpose of the product.

## 2. Technology Stack

Preferred technologies:

- React + TypeScript
- WXT + Vite + Chrome Manifest V3
- Tailwind CSS + shadcn/ui
- Node.js + NestJS
- PostgreSQL + Prisma
- npm workspaces

Architecture should favor simplicity and separation of concerns.

Avoid microservices, unnecessary abstractions, or infrastructure that does not provide immediate value.

## 3. Core Architecture Principles

### 3.1 Local API Execution

All HTTP requests to target APIs must be executed locally by the Chrome Extension.

Our backend must never act as a proxy for these requests.

Request payloads, responses, test credentials, and authentication tokens must not be transmitted to our backend.

### 3.2 Backend Responsibilities

The backend stores:

- Users and teams.
- Collection definitions.
- Request definitions and templates.
- GitHub repository and Pull Request associations.
- Environment definitions.
- Non-sensitive variable definitions and defaults.
- Authentication profile definitions without credentials.
- Pre-request and post-request script source code.
- Sharing metadata and version history.

### 3.3 Local Responsibilities

The extension manages:

- Actual HTTP request execution.
- Runtime environment variable values.
- Sensitive variables.
- Authentication credentials and tokens.
- Pre-request and post-request execution.
- Actual request and response data.
- Optional local execution history.

Authentication tokens should use session-scoped storage whenever possible.

The user must be able to clear locally stored data.

By default, full request and response history should not be persisted.

## 4. Collections and Request Visibility

Callio supports three request scopes.

### 4.1 Team

Shared collections available to authorized team members.

Features:

- Multiple teams.
- Team memberships and roles.
- Shared folders and requests.
- Team-level environment definitions.
- Shared authentication configurations without credentials.
- Editing permissions.
- Version history.

### 4.2 Pull Request

Requests associated with specific GitHub Pull Requests.

Features:

- Multiple API requests per PR.
- Link existing team requests to a PR.
- Create PR-specific requests.
- Override variables and request parameters when needed.
- Generate shareable links.
- Open prepared requests directly from GitHub.
- Preserve request versions used for a particular review.

Access must respect team and GitHub repository permissions. Knowledge of a URL alone must not grant access.

### 4.3 Personal

Private requests and collections belonging to an individual developer.

Features:

- Personal folders and collections.
- Local drafts.
- Optional synchronization of sanitized definitions through the backend.
- Promotion of personal requests into team collections.
- Linking requests to Pull Requests.

No personal credentials, tokens, or execution results should be synchronized.

## 5. Request Editor

Support:

- HTTP methods: GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS.
- URL editing.
- Query parameters.
- Request headers.
- Authentication.
- JSON bodies.
- Raw text bodies.
- Form URL encoded.
- Multipart form data.
- Request-specific variables.
- Pre-request and post-request scripts.

Response viewer:

- Status code.
- Response time.
- Response size.
- Response headers.
- JSON formatting.
- Raw response.
- Script assertions and errors.

The editor must support working with several requests without repeatedly recreating their configuration.

## 6. Variables and Environments

Support variable scopes:

1. Global
2. Team
3. Environment
4. Collection
5. Pull Request
6. Request
7. Runtime/session

Variable resolution priority, highest first:

Runtime > Request > Pull Request > Collection > Environment > Team > Global

Features:

- Placeholder syntax: `{{variableName}}`.
- Variable interpolation in URLs, headers, parameters, bodies, and auth configurations.
- Default values.
- Required variables.
- Sensitive variables.
- Local overrides.
- Missing-variable detection.
- Environment switching.

Example environments:

- Local
- Development
- Staging

Sensitive variable values must remain local.

## 7. Authentication Manager

Support reusable authentication profiles.

Initial profiles may include:

- Admin
- Customer

Authentication methods:

- Bearer Token.
- Basic Auth.
- API Key.
- OAuth 2.0 where applicable.
- Custom authentication requests.

Requirements:

- Token reuse across requests.
- Separate authentication profiles.
- Token isolation by environment and identity.
- Expiration handling.
- Refresh token support when applicable.
- Session-only storage for sensitive tokens.
- No tokens stored in shared request definitions.

A request can reference an authentication profile rather than containing its own authentication implementation.

## 8. Pre-request and Post-request Scripts

Callio must support JavaScript scripting inspired by Postman.

Scripts may be configured at collection and request levels.

### Pre-request

Capabilities:

- Generate UUIDs and timestamps.
- Read resolved variables.
- Set temporary variables.
- Modify request parameters and payloads through a controlled API.
- Calculate hashes and signatures.
- Perform authorized auxiliary HTTP requests.
- Authenticate or prepare test data.
- Cancel execution on failure.

### Post-request

Capabilities:

- Read response status, headers, and body.
- Execute assertions.
- Extract response values.
- Update runtime variables.
- Report validation results.
- Prepare data for subsequent requests.

### Script Security

Scripts must execute in an isolated environment.

They must not have unrestricted access to:

- Chrome extension APIs.
- Browser DOM.
- Local storage.
- Authentication tokens.
- Arbitrary network resources.

Privileged operations must go through a restricted and validated interface.

Shared scripts must be treated as untrusted code, requiring appropriate review and execution authorization.

Do not execute dynamic scripts directly in privileged Manifest V3 contexts.

## 9. Import and Export

### 9.1 cURL Import

Users must be able to paste a cURL command and convert it into an editable API request.

Parse:

- URL.
- HTTP method.
- Headers.
- Query parameters.
- Request body.
- Authentication parameters.

Support multiline commands and common shell quoting conventions.

Parsing must never execute the shell command.

Detect embedded credentials and offer to replace them with local variables.

### 9.2 cURL Export

Generate a cURL command from a request definition.

Sensitive values must be omitted or replaced with placeholders by default.

### 9.3 Postman Import

Support Postman Collection JSON v2.1 initially.

Import collections, folders, requests, variables, authentication definitions, and compatible scripts.

Report unsupported script features clearly.

### 9.4 Postman Export

Export collections compatible with Postman Collection v2.1.

Preserve supported request settings, folders, variables, and scripts where possible.

Never export secrets by default.

### 9.5 Native Format

Support versioned JSON import/export for Callio definitions.

## 10. GitHub Integration

The Chrome Extension should recognize supported GitHub Pull Request pages.

Features:

- Identify repository and PR number.
- Find API requests associated with the PR.
- Open requests in the Callio interface.
- Generate links to prepared requests.
- Allow authors to attach requests to PRs.
- Support private repositories with appropriate authorization.

Opening a link must never automatically execute an HTTP request.

## 11. User Interface

Primary interface:

- Chrome Side Panel.

Optional expanded interface:

- Full browser tab for more advanced editing.

Navigation:

- Search.
- Team Collections.
- Pull Request Collections.
- Personal Collections.
- Environments.
- Authentication Profiles.
- Settings.

The UI should be clean, fast, and familiar to developers who have used Postman.

Avoid unnecessary enterprise features in the initial implementation.

## 12. Database and Backend

The future backend should support:

- Users.
- Teams and memberships.
- GitHub repositories.
- Pull Requests.
- Collections.
- Folders.
- Requests.
- Request versions.
- PR request associations.
- Environments.
- Variable definitions.
- Authentication profile definitions.
- Pre-request and post-request scripts.

Use PostgreSQL with proper relational constraints and tenant isolation.

The detailed schema, access control rules, and API contracts belong in `docs/ARCHITECTURE.md`.

The backend must never become a dependency for executing personal local requests.

## 13. Security Requirements

- Never proxy target API requests through Callio servers.
- Never store target API credentials in the backend.
- Never synchronize execution results to the backend.
- Avoid logging sensitive payloads and headers.
- Validate access to team and PR resources.
- Restrict Chrome host permissions whenever practical.
- Require user confirmation for sensitive operations.
- Treat imported scripts as untrusted code.
- Do not automatically execute requests on page load.
- Prefer development and staging environments.
- Disable production execution by default unless explicitly enabled.
- Allow users to clear all locally stored information.

## 14. Development Roadmap

### Phase 0 — Technical Feasibility

Validate:

- WXT and Manifest V3.
- Chrome Side Panel.
- HTTP requests to localhost.
- Cross-origin requests with host permissions.
- Session-scoped authentication tokens.
- Isolated JavaScript scripts.
- GitHub page integration.

No backend.

### Phase 1 — Core API Client

Implement:

- Request editor.
- HTTP execution.
- Headers, parameters, and body.
- Response viewer.
- Basic local request persistence.

### Phase 2 — Environments and Authentication

Implement:

- Variable resolution.
- Environment management.
- Authentication profiles.
- Token reuse.
- Local credential storage.

### Phase 3 — Script Engine

Implement:

- Pre-request scripts.
- Post-request scripts.
- Runtime variables.
- Assertions.
- Secure execution capabilities.

### Phase 4 — Backend and Sharing

Implement:

- NestJS API.
- PostgreSQL.
- Users and teams.
- Team, PR, and Personal scopes.
- Collections CRUD.
- Access control.
- Request versioning.

### Phase 5 — GitHub Integration

Implement:

- PR detection.
- Associated API requests.
- Deep links.
- Shareable requests.

### Phase 6 — Import and Export

Implement:

- cURL import.
- cURL export.
- Postman import.
- Postman export.
- Native JSON format.

## 15. Development Policy

Development must be incremental.

Only implement the explicitly requested phase or feature.

Do not automatically proceed to another phase.

Avoid generating code for future phases unnecessarily.

### Automated Testing Policy

Automated testing is intentionally deferred.

Until explicitly requested:

- Do not write unit tests.
- Do not create integration or E2E tests.
- Do not introduce Vitest, Jest, or Playwright solely for automated testing.
- Do not generate test fixtures or mock test suites.

TypeScript typechecking and build validation should still be performed.

Provide concise manual verification instructions whenever appropriate.

Do not describe functionality as verified unless it was actually validated.

## 16. Product Philosophy

Callio should remain:

- Lightweight.
- Developer-focused.
- Privacy-first.
- Easy to use.
- Easy to maintain.
- Friendly to small engineering teams.
- Extensible without unnecessary complexity.

Do not attempt to reproduce every Postman feature.

Prioritize the features that simplify everyday API development, testing, collaboration, and code review.
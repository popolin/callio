# Callio

Callio is an API client being developed as an **experimental Google Chrome extension**. The project explores how to create, organize, and send HTTP requests from the browser's side panel while staying on the page you are working on.

> **Work in progress:** the interface, workflows, and data model may change. This repository is a development experiment and is not ready for production use.

![Callio side panel showing a request and authentication options](docs/images/callio-sidepanel.png)

## What the extension does

- Builds and sends HTTP requests with a method, URL, parameters, headers, body, and authentication.
- Displays response status, headers, timing, and content as text or JSON.
- Saves requests locally and organizes them into workspaces and folders.
- Supports variables in requests and environments, including session values.
- Runs scripts before and after requests in an isolated environment.
- Requests access to the selected host when sending a request. Cookies are omitted, and redirects are blocked.

The repository also includes an **experimental API** for GitHub sign-in and shared workspaces. It requires PostgreSQL and a configured GitHub OAuth application. The extension's local features do not require the API.

## What the project explores

Callio explores API testing workflows inside the browser: keeping requests close to the page context, reusing environment settings, automating parts of a request with scripts, and sharing request definitions with other people. The screenshot above shows one stage of the interface; features and appearance may change as the project evolves.

## Run locally

Requirements: Node.js, npm, and Chrome 116 or later.

```bash
npm install
npm run dev
```

To load the extension in Chrome, open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `apps/extension/.output/chrome-mv3`. The `npm run build` command builds the extension and compiles the API.

To try the API and shared workspaces, see [apps/api/README.md](apps/api/README.md). The [apps/api/.env.example](apps/api/.env.example) file lists the required environment variables; keep real credentials out of Git.

## Project structure

| Path | Contents |
| --- | --- |
| `apps/extension` | Chrome extension built with WXT, React, and TypeScript |
| `apps/api` | Experimental API built with NestJS, Prisma, and PostgreSQL |
| `packages/shared-contracts` | Shared types and validation |
| `docs` | Technical documentation |

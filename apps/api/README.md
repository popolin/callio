# Callio API

The API requires PostgreSQL. Copy `.env.example` to `.env` and supply the real
values. The application does not load `.env` automatically; export its values
before `npm run api:dev`, or start the built API with Node's `--env-file` option.

Apply the migrations to a new or disposable database with
`npm run db:migrate --workspace=apps/api`. For an existing database, review the
SQL and back up the database before applying migrations. Never use a production
database for development smoke checks.

`DATABASE_URL` is required in every environment. In production, set
`NODE_ENV=production` and configure all GitHub and extension values. Development
may omit the complete GitHub configuration; sign in then returns 503. The GitHub
OAuth application callback must equal `GITHUB_CALLBACK_URL`. Set
`EXTENSION_REDIRECT_URL` to the installed extension's
`chrome.identity.getRedirectURL('callio')` and `EXTENSION_ORIGIN` to its exact
`chrome-extension://` origin. Use HTTPS and an ingress with its own request rate
limits in production. When traffic passes through a proxy, ensure the API receives
the real client address for its local sign in rate limit.

The API opens its port only after connecting to PostgreSQL. `GET /health` checks
the database and returns 503 if it is unavailable. GitHub sign in cannot be
verified without a configured OAuth application and a disposable test account.

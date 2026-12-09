# Task API

A small Express + TypeScript + PostgreSQL REST API for managing tasks. It is meant to be a
target for practicing containerization, CI/CD and automated deployment. The repository
deliberately contains **no** Dockerfiles, Compose files, CI workflows, IaC or deploy scripts.

## Stack

Node.js (>= 22) · TypeScript · Express 5 · PostgreSQL (`pg`) · Vitest + Supertest · ESLint + Prettier · npm

## Project layout

```
migrations/            SQL migrations, applied in filename order
src/
  app.ts               createApp(db): builds the Express app (no listening). Used by tests
  server.ts            Entrypoint: creates the DB pool, listens, handles graceful shutdown
  migrate.ts           Migration runner (`npm run migrate`)
  config.ts            Reads environment variables
  env.ts               Loads .env if present (real env vars take precedence)
  db.ts                pg Pool factory + the narrow Db interface the app depends on
  errors.ts            HttpError, 404 handler, centralized error handler
  logger.ts            JSON-lines structured logger
  tasks/routes.ts      CRUD endpoints (parameterized SQL)
  tasks/validation.ts  Request body / id validation
tests/
  unit/                No database needed (uses a fake Db)
  integration/         Runs against a real PostgreSQL database
```

## Local setup (Ubuntu on WSL2)

### 1. Node.js

Install Node.js 22 or newer (for example with [nvm](https://github.com/nvm-sh/nvm)):

```bash
nvm install --lts
node -v
```

### 2. PostgreSQL

You need a PostgreSQL server (version 13 or newer) reachable from WSL. How you run it is up to
you: a native install inside WSL, a container you build yourself, or a managed instance. One
option is a native install:

```bash
sudo apt update
sudo apt install -y postgresql postgresql-client
sudo service postgresql start          # WSL usually has no systemd; use `service`
sudo -u postgres psql -c "ALTER USER postgres PASSWORD 'postgres';"
sudo -u postgres createdb tasks
sudo -u postgres createdb tasks_test   # only needed for integration tests
```

WSL notes:

- PostgreSQL does not start automatically when WSL boots unless systemd is enabled.
  Run `sudo service postgresql start` after each WSL restart.
- A server started inside WSL is reachable at `localhost` from both WSL and Windows.
- If PostgreSQL runs on Windows instead, `localhost` usually works from WSL2 with mirrored
  networking. Otherwise use the Windows host IP (`ip route show default | awk '{print $3}'`) and
  allow it through the Windows firewall and `pg_hba.conf`.
- Keep the project inside the Linux filesystem (`~/...`), not `/mnt/c/...`. Watch mode and
  `npm install` are much faster there, and file-change events work properly.

### 3. Install, configure, migrate, run

```bash
npm install
cp .env.example .env        # edit DATABASE_URL / TEST_DATABASE_URL if needed
npm run migrate:dev         # create the tables (runs from TypeScript source)
npm run dev                 # start with auto-reload on http://localhost:3000
```

Try it:

```bash
curl localhost:3000/health
curl localhost:3000/ready
curl -X POST localhost:3000/api/tasks -H 'Content-Type: application/json' \
     -d '{"title":"Write a Dockerfile","description":"multi-stage build"}'
curl localhost:3000/api/tasks
curl -X PUT localhost:3000/api/tasks/1 -H 'Content-Type: application/json' -d '{"completed":true}'
curl -X DELETE localhost:3000/api/tasks/1
```

## npm scripts

| Script                            | Purpose                                              |
| --------------------------------- | ---------------------------------------------------- |
| `npm run dev`                     | Run from source with `tsx` in watch mode             |
| `npm run build`                   | Compile TypeScript to `dist/`                        |
| `npm start`                       | Run the compiled server (`node dist/server.js`)      |
| `npm run migrate`                 | Apply migrations using compiled code (needs `build`) |
| `npm run migrate:dev`             | Apply migrations from TypeScript source              |
| `npm test`                        | Unit tests (no database required)                    |
| `npm run test:integration`        | Integration tests (requires `TEST_DATABASE_URL`)     |
| `npm run test:all`                | Both suites                                          |
| `npm run test:watch`              | Unit tests in watch mode                             |
| `npm run lint` / `lint:fix`       | ESLint                                               |
| `npm run format` / `format:check` | Prettier                                             |
| `npm run typecheck`               | Type-check source and tests without emitting         |

A typical production-style sequence: `npm ci && npm run build && npm run migrate && npm start`.
`npm prune --omit=dev` after building leaves only runtime dependencies. `migrate` and `start`
need only `dist/`, `migrations/`, `package.json` and production `node_modules/`.

## Configuration

All configuration comes from environment variables. A `.env` file in the working directory is
loaded if present, but variables already set in the environment always win.

| Variable              | Default                                             | Description                                |
| --------------------- | --------------------------------------------------- | ------------------------------------------ |
| `PORT`                | `3000`                                              | HTTP port                                  |
| `HOST`                | `0.0.0.0`                                           | Bind address                               |
| `DATABASE_URL`        | `postgres://postgres:postgres@localhost:5432/tasks` | App + migration database                   |
| `TEST_DATABASE_URL`   | none                                                | Integration-test database (**truncated**)  |
| `LOG_LEVEL`           | `info`                                              | `debug`, `info`, `warn`, `error`, `silent` |
| `SHUTDOWN_TIMEOUT_MS` | `10000`                                             | Grace period before a forced exit          |

`DATABASE_URL` is a standard libpq connection URI. Append `?sslmode=require` for managed
databases that require TLS.

## API

A task looks like this:

```json
{
  "id": 1,
  "title": "Write a Dockerfile",
  "description": "multi-stage build",
  "completed": false,
  "createdAt": "2026-12-08T21:00:00.000Z"
}
```

| Method & path           | Body                                              | Success                      |
| ----------------------- | ------------------------------------------------- | ---------------------------- |
| `GET /health`           | none                                              | `200 {"status":"ok",...}`    |
| `GET /ready`            | none                                              | `200` or `503` if DB is down |
| `GET /api/tasks`        | none                                              | `200` array, ordered by id   |
| `GET /api/tasks/:id`    | none                                              | `200` task                   |
| `POST /api/tasks`       | `title` (required), `description`, `completed`    | `201` task + `Location`      |
| `PUT /api/tasks/:id`    | any subset of `title`, `description`, `completed` | `200` task                   |
| `DELETE /api/tasks/:id` | none                                              | `204`                        |

Validation rules: `title` is a non-empty string, trimmed, up to 200 characters. `description`
is a string up to 2000 characters. `completed` is a boolean. Unknown fields are rejected.
`PUT` updates only the fields you send.

Errors are always JSON:

- `400 {"error":"Validation failed","details":[...]}` for invalid input
- `400 {"error":"Malformed JSON body"}` when the body isn't valid JSON
- `404 {"error":"Task 7 not found"}`
- `500 {"error":"Internal server error"}`, with details written to the log rather than the response

### Health vs. readiness

- `/health` is **liveness**. It never touches the database, so a database outage doesn't
  cause your orchestrator to restart healthy processes.
- `/ready` is **readiness**. It runs `SELECT 1` and returns `503` when the database is
  unreachable, so traffic can be routed away.

## Operational behavior

- **Logging:** one JSON object per line. Info and debug go to stdout, warn and error to stderr.
  Every request is logged with method, path, status and duration.
- **Graceful shutdown:** on `SIGTERM`/`SIGINT` the server stops accepting connections, finishes
  in-flight requests, closes the DB pool and exits `0`. If draining takes longer than
  `SHUTDOWN_TIMEOUT_MS`, it exits `1`.
- **Migrations:** `migrations/*.sql` files are applied once each, in filename order, each in a
  transaction. Applied files are recorded in `schema_migrations`. Re-running is a no-op. Add
  new changes as new files (for example `002_add_due_date.sql`). Never edit an applied file.
  The command exits non-zero on failure, so it can gate a deployment.
- **Startup does not require the database.** The server starts and serves `/health` even if
  PostgreSQL is down, and `/ready` reports the problem.

## Tests

- **Unit tests** (`tests/unit`) cover validation, routing, error handling and health/readiness.
  They use a fake `Db`, so no database is needed.
- **Integration tests** (`tests/integration`) run migrations against `TEST_DATABASE_URL`, then
  exercise the full CRUD lifecycle through HTTP. They **truncate the `tasks` table**, so always
  point them at a dedicated, disposable database. Never use your dev or prod database.

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/tasks_test npm run test:integration
```

If `TEST_DATABASE_URL` is unset, the integration suite fails immediately with an explanatory
error instead of silently skipping.

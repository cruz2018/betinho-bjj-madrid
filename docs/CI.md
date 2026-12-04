# Continuous Integration — Betinho BJJ Madrid

## Purpose

`.github/workflows/ci.yml` checks every change to `master` automatically, so
type errors, lint errors, failing tests and broken builds are caught in the
Pull Request instead of in production.

CI only **validates**. It never deploys: Vercel builds previews and production
through its own GitHub integration, independently of this workflow.

## When it runs

| Trigger | When |
|---|---|
| `pull_request` | A Pull Request targeting `master` is opened, updated or reopened |
| `push` | A commit lands on `master` (for example a merged Pull Request) |
| `workflow_dispatch` | Manually: GitHub → **Actions** → **CI** → **Run workflow** |

A new push to a Pull Request cancels that Pull Request's previous, outdated
run. Runs on `master` are never cancelled.

## Quality gates

One job, **Quality gates**, runs on `ubuntu-latest` with Node.js 24 and a
15-minute timeout. Each step must pass; the first failure stops the job and
marks the check as failed.

| # | Step | Command |
|---|---|---|
| 1 | Checkout repository | `actions/checkout` v7.0.1 |
| 2 | Setup Node.js (from `.nvmrc`) with npm cache | `actions/setup-node` v7.2.0 |
| 3 | Install dependencies | `npm ci --no-audit --no-fund` |
| 4 | TypeScript (app) | `npx tsc -p tsconfig.app.json --noEmit` |
| 5 | TypeScript (Node / tests) | `npx tsc -p tsconfig.node.json --noEmit` |
| 6 | ESLint | `npm run lint` |
| 7 | Unit tests | `npm test` |
| 8 | Production build | `npm run build` |

## Node.js version

`.nvmrc` at the repository root holds the Node.js major version (`24`). It is
the single source of truth: CI reads it through `node-version-file: .nvmrc`,
and locally [nvm](https://github.com/nvm-sh/nvm) reads the same file:

```bash
nvm install   # first time only: installs the version in .nvmrc
nvm use       # switches this shell to it
node -v       # v24.x
```

To change the version, edit `.nvmrc` only; CI follows automatically.

Node.js 24 is required because `npm test` runs the `.ts` test files directly
with `node --test`, which relies on Node's built-in TypeScript type stripping.
Vercel's project setting (**Settings → Build and Deployment → Node.js
Version**) should match, so production builds use the same major version.

`npm ci` installs exactly what `package-lock.json` records. If you change
`package.json`, commit the updated `package-lock.json` too, or CI fails at
step 3.

## Investigating a failed check

1. Open the Pull Request → **Checks** tab (or the red ✗ next to the commit)
   → **CI / Quality gates** → **Details**.
2. Expand the failed step: its log shows the exact error.
3. Reproduce locally with the same Node.js version and command:

   ```bash
   nvm use
   npm ci
   npx tsc -p tsconfig.app.json --noEmit
   npx tsc -p tsconfig.node.json --noEmit
   npm run lint
   npm test
   npm run build
   ```

4. Fix, commit and push to the same branch: CI runs again automatically.

Common causes:

| Failing step | Usual cause |
|---|---|
| Install dependencies | `package.json` changed without `package-lock.json` |
| TypeScript | Type error, or an unused variable or parameter |
| ESLint | Lint rule violation; `npm run lint` shows the file and line |
| Unit tests | A behaviour change broke `tests/*.test.ts`; update the code or the test deliberately |
| Production build | Missing import or asset |

A run can be re-started without new commits from the run page:
**Re-run jobs** → **Re-run failed jobs**.

## Security

- The workflow token is read-only (`permissions: contents: read`).
- `persist-credentials: false`: the token is not left in the checked-out
  repository for later steps.
- No secrets are used. Pull Requests from forks run with the safe
  `pull_request` event, never `pull_request_target`.
- Only official GitHub actions (`actions/checkout`, `actions/setup-node`),
  pinned to full commit SHAs with the release version in a comment, so a
  moved or compromised tag cannot change what runs. To update, take the SHA of
  the new release tag from the action's Releases page and update both the SHA
  and the comment.
- The workflow file was checked for structure (triggers, permissions,
  concurrency, timeout, steps) by parsing the YAML. The dedicated linter
  `actionlint` was not run; the first run on GitHub validates the workflow in
  its real environment.

## Required status check

To block merging when CI fails, add **`Quality gates`** as a required status
check on `master` (see [Git Workflow → Branch protection](GIT_WORKFLOW.md#branch-protection-github)).
The check must have run at least once (for example on the Pull Request that
adds this workflow) before GitHub offers it in the list.

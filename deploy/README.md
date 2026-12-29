# StuStaPay local production deployment

By default, the local deployment command builds both web applications, updates the existing backend Git checkout in place, runs database migrations, restarts the backend services, and overwrites the live Azure Blob paths.

## Setup

1. Copy `deploy/common.env.example` to `deploy/common.env`.
2. Copy `deploy/environments/primary.env.example` to `deploy/environments/primary.env`.
3. Fill in the Azure subscription, SSH host/key, and public smoke-test URLs.
4. Log into Azure locally with an account that can upload and download blobs in the configured container.
5. Ensure the SSH user has passwordless sudo for Git, switching to the backend runtime user, and controlling the configured systemd services.

The `.env` files are ignored by Git. Never store Azure keys, SAS tokens, SSH private keys, or backend credentials in tracked files.

## Commands

Run commands from the repository root:

```bash
tools/deploy/cli.sh dry-run --env primary
tools/deploy/cli.sh deploy --env primary
tools/deploy/cli.sh deploy --env primary --backend-only
tools/deploy/cli.sh deploy --env primary --yes
tools/deploy/test.sh
```

`dry-run` validates the clean local branch and pushed commit, Azure access, SSH/sudo access, the remote checkout, virtual environment, config file, and all configured services. It does not build, upload, pull, migrate, or restart anything.

`deploy` repeats the preflight, builds both web applications without the Nx cache, displays the resolved production target, and requires confirmation. `--yes` skips only that confirmation and is intended for an already reviewed non-interactive run.

`tools/deploy/test.sh` runs isolated command and recovery tests with mocked Git, systemd, SSH, and Azure commands. It never connects to production.

## Deployment behavior

- For a backend-only deployment, use `--backend-only` to skip both web builds and uploads. The full preflight, confirmation, backend recovery policy and public smoke checks still apply.
- The local checkout must be clean, on the configured branch, and exactly match `origin/<branch>`.
- The remote checkout must also be clean and on the configured branch.
- All backend services stop before the fast-forward-only pull, editable dependency installation, and migration. The dedicated virtual environment is normalized to the configured runtime user before pip runs so existing root-owned package files can be replaced safely.
- The remote commit must exactly match the validated local commit before migration starts.
- After the backend is healthy, the web builds overwrite `dist/apps/administration` and `dist/apps/customerportal` in the configured container. Existing unrelated or stale blobs are not deleted.
- Both uploaded `index.html` files are downloaded and compared with the local builds. Every referenced JavaScript bundle must exist before public smoke checks run.

## Failure boundary

Before migration begins, a failure restores the previous clean Git commit, reinstalls its dependencies, and restarts the services. Once migration starts, the command never rewinds Git or the database automatically.

If migration fails, services remain stopped and the command prints their state. If service startup, Azure upload, or a public smoke check fails after migration, the new backend remains installed and the command reports the deployed commit, service state, and which frontend uploads were verified. Resolve that state explicitly; there are no automatic database down-migrations.

## Receipt generation

The administration and customer portals read stored receipts. Once signing finishes with `done` or `failure`, the database queues a receipt. Both portals return 404 until the generator stores the receipt JSON.

For an in-place virtualenv installation, check the user, paths and configuration in [stustapay-bon-generator.service](stustapay-bon-generator.service). Install the unit under `/etc/systemd/system`, run `systemctl daemon-reload` and enable it with `systemctl enable --now stustapay-bon-generator.service`. Debian installations already ship a unit. Include the service in the effective `BACKEND_SERVICES` list, including any environment-specific override, so it stops during migrations.

Check the timestamp and `healthy` flag in `/run/stustapay-bon-generator/bon.json` for the virtualenv service. Verify receipt processing separately. The generator retries outstanding jobs on writable nodes every 30 seconds. If an order still returns 404, inspect its `tse_signature.signature_status`, `bon.generated_at` and whether `bon.bon_json` is present. Orders with a `new` or `pending` signature still need the TSE controller.

## Initial Fiskaly rollout

For the in-place virtualenv deployment, use [stustapay-tse-controller.service](stustapay-tse-controller.service). Verify the runtime user, repository path, Python executable, configuration file and PUK directory against the target. Install the unit under `/etc/systemd/system`, reload systemd and include it in the target environment's `BACKEND_SERVICES` so database migrations stop the controller alongside the other services. Enable startup on boot once the controller is verified. For the Debian package use its packaged unit instead. Run only one controller per database.

Before starting the controller, review queued provisioning jobs and pending signatures. Startup resumes eligible jobs and handles interrupted requests. Check the timestamp and `healthy` flag in `/run/stustapay-tse-controller/tses.json` after startup. This check covers database connectivity and schema revision. Verify TSE and client registration separately.

The normal deployment leaves the server configuration alone. For the first setup only, set `DEPLOY_FISKALY_INIT=true` on both dry-run and deploy. Prepare two private files beside the server configuration, using the same filename with the suffixes `.before-fiskaly` (exact backup) and `.fiskaly-ready` (candidate with only the new management block). Keep both at mode 0600. The runtime user must own the candidate and the private PUK directory. The helper validates the candidate with the updated backend before migration and activates it atomically after migration. Keep the backup protected. Omit the flag for subsequent deployments. See [Fiskaly operations](../docs/fiskaly-operations.md).

The one-time transition from the pre-cleanup release checks the exact old file tree, the sanitized base commit, ancestry and changes outside development metadata before aligning the checkout. Normal updates remain fast-forward only.

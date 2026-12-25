StuStaPay
=========

Electronic Payment System for Festivals, developed for [StuStaCulum](https://stustaculum.de)

Use NFC wristbands to quickly pay at events!


<img style="float: right; width: 25%;" src="assets/logo.png" alt="StuStaPay logo"/>

## Idea

- Free software digital payment system for festivals
- Every user has a NFC chip (in their wristband)
- Users can top up their credit via Cash, card or online payment services
- They can buy products at points of sales, where their credits are deduced
- Designed to comply with German fiscal laws (digital signatures with TSE)

## [Documentation](https://stustapay.github.io/docs/intro)

## Components

### Core

All transactions go through the core.

It provides library functions to process changes in the database.

The database ensures transaction-safe handling of the payment processing logic.
It's the source of truth for account funds, order processing and offered products.

### Terminalserver

API contacted by point of sale terminal requests, uses features from the core.

### Administration

API contacted by the management interface, uses features from the core.

### TSE signatures

All transactions need to be signed by
a [federally approved security module](https://de.wikipedia.org/wiki/Technische_Sicherheitseinrichtung) (as defined
by [Kassensicherungsverordnung - KassenSichV](https://de.wikipedia.org/wiki/Kassensicherungsverordnung))

### App

- Operated at points of sale
- Is connected via HTTP calls to StuStaPay core
- Registers customer's orders
- Can scan and validate NFC tags

### Webapps

Each one runs on separate Python webserver, which talks to the core database.

#### Administration site

Configuration of products, cash desks, accounts, ...

#### User Self Service Portal

- Top up account with online payment
- Get payment receipts
- Pay back money after the event

## Tech stack

### Core

- Python
- PostgreSQL DB
- asyncpg
- FastAPI
- uvicorn

### TSE integration

- TSE hardware module

### Ordering Terminal

- Android telephone with NFC reader
- Kotlin
- jetpack compose

### Webapps for Management and User Self-Service

- react
- nodejs

## Local development

- **Backend & admin web together**
  - Create a local config if you do not have one yet:
    - `cp etc/config.yaml config.yaml`
    - adjust it for your local database and services
  - Start the core development environment from the repo root:
    - `make dev`
  - This will start:
    - the main backend APIs (`terminalserver-api`, `administration-api`, `customerportal-api`)
    - the administration web frontend (available at http://localhost:4200/)

- **Backend only**
  - `make dev-backend`

- **Admin web only**
  - From the repo root:
    - `make dev-web`
  - Or, directly in `web/`:
    - `cd web && npm run start`

## Dependency checks

[Dependency audits](.github/workflows/security.yaml) run weekly and on pull requests that change
dependency files. The workflow checks the Python environment, the web lockfile and the Android
release dependencies. Scheduled runs also check Tap to Pay when both SumUp repository secrets
are available. [Dependabot](.github/dependabot.yml) proposes updates weekly.

The Python check excludes [CVE-2026-137940](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9).
The banner validator uses no Pillow ImageMath operations. Remove the exception when a patched
version is available or before introducing ImageMath.

## Deployment

The [deployment tools](tools/deploy/) use the [local deployment configuration](deploy/README.md).
Use Node.js 24 for the frontend builds. Run `dry-run` to validate the pushed commit and production
prerequisites, then `deploy` to update the backend checkout, migrate the database, restart services,
and publish both frontends.

Revision `0000080` marks ticket vouchers with a current or previous wristband assignment as redeemed.
Before rollout, check the database backup and review outstanding payout runs. Open runs with
insufficient funds or missing wristbands can no longer be exported or completed. Reconcile any
files already submitted to the bank before revoking or replacing a run.

## License

Released under the **GNU Affero General Public License** version 3 or later,
see [authors](authors.md) and [license](LICENSE) for details.

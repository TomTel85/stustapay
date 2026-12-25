# Web

Web interfaces for StuStaPay.

## Installation

Use Node.js 24 and run `npm ci` in `web/` to match CI.
After changing dependencies, run `npm audit` and verify both web apps.

## Development

Run `npx nx run administration:translate` from `web/` to extract English and German
keys with i18next-cli. The generated JSON under `apps/administration/src/assets/locales/`
is for review. The portal loads its translations from `src/locales/`.

Openapi code generation

```shell
npx @rtk-query/codegen-openapi openapi-config.ts
```

## Running

### Administration

To start the StuStaPay administration site:

- `npm run start` (internally, this calls `nx serve administration`)
- go to http://localhost:4200/ for development, it supports autoreload!

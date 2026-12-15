# Dependency audit exceptions

CI runs `pnpm audit --audit-level high` on every PR (BE-9.4). A high or critical advisory either gets fixed (an exact-version bump or a `pnpm-workspace.yaml` override) or is recorded here, with the reason, and listed in `auditConfig.ignoreGhsas`. Each exception is checked again at every dependency update and at handover.

Last full review: **15 Dec 2026**, `pnpm audit` with 2 high and 10 moderate advisories before the fixes below.

## Fixed

| Advisory | Package (path) | Fix |
|---|---|---|
| GHSA-7589-6fvf-x4pw (high, ReDoS) | `effect` 3.20.0 (api → prisma → @prisma/config) | Override `effect: 3.22.6` in `pnpm-workspace.yaml` (patch-compatible). `prisma validate`, `migrate status`, `generate` and the full test suites pass. Remove the override once Prisma depends on ≥ 3.22.1. |

## Accepted (high)

| Advisory | Package (path) | Why it does not apply | Review when |
|---|---|---|---|
| GHSA-2756-j7rr-9464 (high, Zip Slip) | `unzipper` 0.10.14 (api → exceljs 4.4.0) | The flaw is in `unzipper.Extract`, which writes zip entries to disk. ExcelJS only calls `unzipper.Parse` (in memory), and only from its streaming `WorkbookReader`, which this codebase never uses (imports and exports use `workbook.xlsx.load` / `writeBuffer`). The fix (0.12.5) is outside ExcelJS's `^0.10.11` range. | An ExcelJS release that moves to unzipper ≥ 0.12.5, or any use of `ExcelJS.stream.xlsx` |

## Moderate (not gated; noted)

| Advisory | Package (path) | Note |
|---|---|---|
| GHSA-w5hq-g745-h8pq | `uuid` (api → exceljs) | Only affects v3/v5/v6 with a caller-supplied buffer; ExcelJS calls `v4()` without one. |
| GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 | `minimatch` (jest) | Development and CI only; not in the production images. |
| GHSA-3g3m-2fjr-6pw4, GHSA-qxr8-q827-836c, GHSA-c6wh-w8c3-cv3g | `glob` (jest) | Development and CI only; not in the production images. |

# 🏢 Enterprise IT Asset Management (ITAM) System — Release v3.1.0

## 🚀 Release Overview
Release **v3.1.0** builds on the v3.0.0 security & infrastructure baseline to resolve all high-severity UI/backend disconnects surfaced in the full software audit and introduces major enterprise asset lifecycle capabilities: **Automated Depreciation & Net Book Value (NBV) Reporting**, a **Polymorphic Attachment Vault**, **Self-Service TOTP 2FA Management with Admin Enforcement**, **HTML5 Canvas Handover Signatures**, and a **Granular Role & Permission Matrix UI**.

All **4 backend test suites (79 / 79 tests)** pass across the full API, security, custom fields, and v3.1 enhancement verification suites.

---

## ✨ New Enterprise Capabilities

- **Automated Asset Depreciation & Net Book Value (NBV) Ledger:**
  - Added Straight-Line (`SLN`) and Double-Declining Balance (`DDB`) book value calculations in `DepreciationService` (`GET /api/v1/reports/depreciation`, plus CSV/XLSX `entity=depreciation` exports).
  - Added the **Book Value & Depreciation** card on the Asset Detail page showing Purchase Cost, Depreciation Method, Accumulated Depreciation, Current Net Book Value, Monthly Write-off, and Remaining Life.
  - Added the **Book Value & Depreciation** portfolio tab in **Reports** with interactive `SLN` / `DDB` schedule comparison.
- **Polymorphic Document & Media Attachment Vault:**
  - Added secure multipart upload, download, and deletion (`GET/POST /api/v1/attachments/:entityType/:entityId`, `GET /api/v1/attachments/file/:id`, `DELETE /api/v1/attachments/:id`) supporting `ASSET`, `TICKET`, `MAINTENANCE`, and `LICENSE` records with path-traversal protection and employee ticket ownership checks.
  - Integrated the **Attachment Vault** UI across Asset Detail, Tickets, Employee Portal, Maintenance Completion, and Software Licenses.
- **Self-Service 2FA Enrollment UI & Admin Policy Enforcement:**
  - Added the **Account Security** modal (`Security2FAModal`) accessible from the header and sidebar for password updates and TOTP 2FA setup (generating QR data URLs via `/auth/setup-2fa` and secret keys) and disabling/recovery code management.
  - Enforced `require2faAllAdmins` with `2FA_SETUP_REQUIRED` (`403`) gating for `IT_ADMIN` and `SUPPORT_ENGINEER` accounts when enabled in Customization Feature Flags.
- **Canvas Biometric/Stylus Handover Signatures:**
  - Upgraded `HandoverSignModal` with an HTML5 `<canvas>` signature pad (`toDataURL('image/png')`) supporting pointer/touch drawing, canvas clearing, and configurable `customHandoverTerms` embedded into generated PDF handover receipts.
- **Granular Role & Permission Matrix UI:**
  - Added `GET /api/v1/system/roles` and `PUT /api/v1/system/roles/:id/permissions` backed by `Role` and `RolePermission`, paired with a live **Roles & Permissions** tab in **Settings**.

---

## 🐛 High-Severity Bug Fixes & UI/Backend Alignments

- **Non-Asset Custom Fields Persistence:** Added `customFields` columns to `Employee`, `Ticket`, `MaintenanceRecord`, `SoftwareLicense`, and `Consumable` (SQLite & PostgreSQL Prisma schemas), unified validation via `CustomFieldsEngine.validateValues()`, and wired custom field renderers/displays into every corresponding page and modal.
- **Full-Fleet Asset Valuation KPI:** Fixed `AssetsPage` Fleet Valuation total via server-side `prisma.asset.aggregate` so KPI totals remain accurate across pagination rather than summing only the active page slice.
- **Asset Dispose / Retire Workflows & Edit Status Guard:** Added `AssetDisposeModal` (`POST /allocations/dispose`), Retire & Archive buttons (`DELETE /assets/:id`), and dynamic Edit status filtering that hides workflow-only statuses (`ASSIGNED`, `DISPOSED`, `RETIRED`) from manual asset edits.
- **Reports Page Entity Columns:** Fixed `Custody Allocations`, `Maintenance`, `Licenses`, `Consumables`, and `Disposals` tabs to render entity-specific human-readable Asset Tags, Names, Employees, Dates, and Costs instead of raw UUIDs or generic placeholders.
- **Employee Portal Ticket Replies, Specs & Scanner Role Isolation:**
  - Added clickable ticket conversation & reply modals (`GET /tickets/:id`, `POST /tickets/:id/comments`) and Attachment Vault access inside `/portal/my-assets`.
  - Replaced staff-only asset tracker calls on assigned assets with a read-only Equipment Specs modal to eliminate 403 errors for employees.
  - Role-gated and feature-flag-gated the global barcode scanner trigger for `EMPLOYEE` accounts.
- **Helpdesk Triage & Settings / Scheduler Fixes:**
  - Added `PENDING_USER`, `PENDING_VENDOR`, and `REOPENED` status filters, `/tickets/assignees` engineer selection, and `isInternal` internal engineer notes on `TicketsPage`.
  - Added **Verify Integrity Chain** button under Settings -> Immutable Audit Logs, synced Settings `NumberingEngine` prefixes/patterns, exposed Vendor & Location CSV bulk imports, and routed `/backup` + `/system/backup` cleanly from the sidebar **Disaster Recovery** link.
  - Fixed midnight `"00:00"` backup hour parsing, license-expiry scheduler notification deduplication/active-admin filtering, and `jobsCount` telemetry in `JobScheduler`; ensured `resetAllDefaults()` also resets numbering schemes and email templates.

---

## 📦 Upgrading to v3.1.0

1. Pull the latest release:
   ```bash
   git pull origin main
   ```
2. Install dependencies, push non-destructive schema updates (`customFields` columns), and rebuild:
   - **Windows:** Run `setup.bat` or `setup.ps1` (or `npm run setup:prod`)
   - **Linux / macOS:** Run `./setup.sh`

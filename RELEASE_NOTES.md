# 🚀 Release Notes — Version 3.1.0 (v3.1.0)

## Overview
Enterprise IT Asset Management Platform (ITAM) **v3.1.0** resolves all Tier-1 UI/backend disconnects identified during the v3 software audit and adds automated asset depreciation & Net Book Value (NBV) reporting, a polymorphic document Attachment Vault, self-service TOTP 2FA enrollment with admin policy gating, HTML5 canvas handover signatures, and a granular Role & Permission Matrix UI.

---

## ✨ New Features & Enterprise Capabilities

- **Depreciation & Net Book Value (NBV) Ledger:** Supports Straight-Line (`SLN`) and Double-Declining Balance (`DDB`) schedules via `GET /api/v1/reports/depreciation`, CSV/XLSX `depreciation` exports, per-asset NBV breakdown cards on Asset Detail, and the interactive **Book Value & Depreciation** tab in Reports.
- **Polymorphic Attachment Vault:** Secure multipart upload, download, and deletion (`/api/v1/attachments/*`) with RBAC/ticket ownership checks and path-traversal guards across **Assets**, **Tickets**, **Employee Portal**, **Maintenance**, and **Software Licenses**.
- **Self-Service 2FA Enrollment & Enforcement:** New **Account Security** modal (`Security2FAModal`) generating TOTP setup QR codes (`qrCodeDataUrl`), plus `2FA_SETUP_REQUIRED` policy enforcement for `IT_ADMIN` and `SUPPORT_ENGINEER` when `require2faAllAdmins` is enabled.
- **HTML5 Canvas Handover Signatures:** Digital stylus/pointer `<canvas>` signature pad (`HandoverSignModal`) producing PNG data URLs embedded directly in PDF custody handover certificates alongside configurable terms.
- **Granular Role & Permission Matrix UI:** Manage role-to-permission assignments (`GET /api/v1/system/roles`, `PUT /api/v1/system/roles/:id/permissions`) directly under **Settings → Roles & Permissions**.

---

## 🐛 Bug Fixes & Audit Remediations

- **Full-Fleet Valuation KPI:** Server-side `prisma.asset.aggregate` keeps Fleet Valuation accurate across all pages instead of summing only the current paginated page.
- **Non-Asset Custom Fields Persistence:** Added `customFields` schema columns (SQLite & PostgreSQL), shared validation (`CustomFieldsEngine.validateValues()`), and dynamic UI fields/displays for **Employees**, **Tickets**, **Maintenance**, **Licenses**, and **Consumables**.
- **Asset Dispose / Retire UI & Edit Status Filtering:** Added in-UI Dispose (`AssetDisposeModal`) and Retire & Archive workflows across Assets and Asset Detail, and removed workflow-only statuses (`ASSIGNED`, `DISPOSED`, `RETIRED`) from manual Edit dropdowns.
- **Reports Columns Overhaul:** Fixed `Custody Allocations` and all report tabs to render human-readable asset tags, equipment names, employee names, dates, and financial costs instead of raw UUIDs.
- **Employee Portal Enhancements:** Added clickable Ticket Thread & Reply modals with Attachment Vault, replaced staff-only tracker buttons with a read-only Equipment Specs modal (eliminating employee 403 errors), and hid the barcode scanner trigger for `EMPLOYEE` accounts.
- **Helpdesk Triage, Scheduler & Settings Completeness:**
  - Added `PENDING_USER`, `PENDING_VENDOR`, and `REOPENED` filters, assignee dropdown (`GET /tickets/assignees`), and `isInternal` engineer-only notes on `TicketsPage`.
  - Added **Verify Integrity Chain** button under Settings → Immutable Audit Logs, Vendor/Location CSV bulk imports, `NumberingEngine` sync, and sidebar **Disaster Recovery** routing (`/backup`).
  - Fixed `"00:00"` midnight scheduler parsing, license-expiry alert deduplication/active-admin filtering, `LOW_STOCK` notification category routing, and ensured `resetAllDefaults()` resets numbering schemes and email templates.

---

## 🧪 Verification Summary
- **Backend Automated Tests (`jest --runInBand`):** **4 suites passed (79 / 79 tests passing)** covering Security & RBAC, ITAM workflows, Custom Fields, and v3.1 enhancements.
- **Production Builds:** Backend (`tsc`) and Frontend (`tsc && vite build`) compile cleanly with zero errors.
- **Live Browser End-to-End Check:** Verified across Super Admin and Employee Portal flows with zero console or HTTP 4xx/5xx errors.

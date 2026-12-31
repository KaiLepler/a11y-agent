---
name: a11y-wcag22-playwright-audit
description: Executes dynamic WCAG 2.2 Level AA browser testing using Playwright and @axe-core/playwright (or Playwright MCP), outputs W3C EARL JSON-LD results, and generates regional accessibility compliance statements for Global (VPAT 2.5Rev INT), EU (EN 301 549 / EAA Model Statement), US (VPAT 2.5Rev 508), and APAC.
---

# Playwright WCAG 2.2 AA Assessment & Compliance Reporting

Use this skill after `A11Y-TODO.md` has zero open `Critical` or `Serious` static blockers to verify rendered DOM and interactive browser behavior against **WCAG 2.2 Level AA** and generate an official compliance status statement.

## Step 1: Pre-Flight & Environment Readiness
1. Check `A11Y-TODO.md`. If open `Critical` or `Serious` items remain and `--force` was not requested, stop and report that static blockers must be cleared first.
2. Identify the target URL (local preview server, e.g., `http://localhost:4321` / `http://localhost:3000`, or Azure ephemeral preview URL). Start the preview server in the background if not already running.

## Step 2: Execute Playwright WCAG 2.2 AA Verification
Run the repository's Playwright accessibility suite (or execute via Playwright MCP / temporary runner script using `@axe-core/playwright`) across all primary routes, interactive states (open modals, expanded menus, form validation errors), and both desktop (`1280x720`) and mobile reflow (`320x568`) viewports.

### Required Automated Checks
1. **Axe-Core WCAG 2.2 Level AA Rule Set:**
   Configure `AxeBuilder` with explicit WCAG 2.0, 2.1, and 2.2 A/AA tags:
   ```ts
   const results = await new AxeBuilder({ page })
     .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
     .analyze();
   ```
2. **Playwright Behavioral Checks for WCAG 2.2 AA Deltas (Beyond Static DOM):**
   - **`2.4.11` Focus Not Obscured (Minimum):** Tab sequentially through interactive controls (`page.keyboard.press('Tab')`) and assert that `document.activeElement.getBoundingClientRect()` is not completely covered by any `position: fixed` or `position: sticky` header, footer, or cookie banner.
   - **`2.5.8` Target Size (Minimum):** Query all visible interactive elements (`a`, `button`, `input`, `select`, `[role="button"]`, `[tabindex="0"]`) and verify bounding boxes are at least `24x24` CSS pixels (unless exempt via inline text or 24px spacing circle).
   - **`1.4.10` Reflow:** At viewport `320x568`, verify `document.documentElement.scrollWidth <= window.innerWidth` (no horizontal scrolling required for vertical reading layouts).
   - **`2.1.2` No Keyboard Trap:** Verify `Tab` and `Shift+Tab` cycle cleanly without getting stuck on custom widgets.

If any Playwright assertion fails, log the failure back into `A11Y-TODO.md` with its standardized `[WCAG-<SC>|<ACT-Rule-ID>|<Rule-Slug>]` ID and mark the compliance statement as **Partially Compliant / Non-Compliant** accordingly.

## Step 3: Persist Canonical W3C EARL Evidence
Write machine-readable test outcomes to `reports/a11y-earl-results.json` using **W3C EARL (Evaluation and Report Language) JSON-LD**:
- Map each tested WCAG 2.2 A/AA criterion to:
  - `earl:passed` — Automated rules and Playwright behavioral checks executed with `0` violations.
  - `earl:failed` — One or more violations detected (include route, selector, and standardized finding ID).
  - `earl:cantTell` — Criterion requires manual human or screen-reader evaluation (`3.2.6`, `3.3.7`, `3.3.8`, `1.2.x` captions/audio description quality, `2.4.6` heading/label clarity, `3.3.2` instruction clarity).

## Step 4: Generate Regional Compliance Status Statement
Transform `reports/a11y-earl-results.json` into the requested regional report file in `reports/` (default to `INT` if unspecified). **Never alter `earl:cantTell` criteria into `Supports`—always label them `Not Evaluated (Requires Manual Verification)`.**

### Supported Regional Output Formats

#### Option A: `INT` — Global Unified Report (`reports/a11y-acr-vpat25-int.md`)
- **Standard:** ITI **VPAT® 2.5Rev — International Edition (INT)** (Accessibility Conformance Report).
- **Covers:** WCAG 2.2 Level A & AA, EU EN 301 549, and US Revised Section 508 in one unified matrix.
- **Conformance Levels (per ITI specification):**
  - `Supports` (only when automated + verified checks pass with zero open issues)
  - `Partially Supports` (some functionality does not meet criterion)
  - `Does Not Support` (majority of functionality fails criterion)
  - `Not Applicable` (feature not present, e.g., no video/audio media)
  - `Not Evaluated` (mandatory label for manual-only WCAG 2.2 criteria)

#### Option B: `EU` — European Union (`reports/a11y-eu-statement.md`)
- **Standard:** **EU Model Accessibility Statement** (Commission Implementing Decision (EU) 2018/1523) aligned with **EN 301 549** and the **European Accessibility Act (EAA / Directive (EU) 2019/882)**.
- **Required Sections:**
  1. **Compliance Status:** `Fully compliant` (only if manual sign-off is also complete and 0 failures exist), `Partially compliant`, or `Non-compliant`.
  2. **Non-Accessible Content:** Bullet list of open `[WCAG-<SC>|...]` items mapped to EN 301 549 Clause 9 / Clause 11 requirements, plus disproportionate burden or out-of-scope exemptions if applicable.
  3. **Preparation of this Statement:** Date, evaluation method (`Automated Playwright + axe-core WCAG 2.2 AA scan` + pending manual screen-reader audit status), and EARL artifact reference.
  4. **Feedback and Contact Information** & **Enforcement Procedure** placeholders for the target EU member state / organization.

#### Option C: `US` — United States (`reports/a11y-acr-vpat25-508.md`)
- **Standard:** ITI **VPAT® 2.5Rev — 508 Edition** (Revised Section 508 of the Rehabilitation Act & ADA Title II/III WCAG 2.2 AA alignment).
- **Required Chapters:** WCAG 2.2 Level A/AA tables + Section 508 Chapter 3 (Functional Performance Criteria), Chapter 5 (Software/Web), and Chapter 6 (Support Documentation).

#### Option D: `APAC` — Asia-Pacific Conformance Matrix (`reports/a11y-apac-statement.md`)
- **Standard:** Criterion-by-criterion WCAG 2.2 Level A/AA conformance table cross-mapped to regional frameworks:
  - **Japan:** `JIS X 8341-3:2016` (includes tested page URLs, test date, and criterion-level Pass/Fail/Not Tested table required for Japanese public/enterprise disclosures).
  - **Australia / New Zealand:** `AS EN 301 549`
  - **South Korea:** `KWCAG 2.2` (Korean Web Content Accessibility Guidelines)
  - **India:** `GIGW 3.0` / `IS 17802`
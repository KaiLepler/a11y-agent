---
name: a11y-wcag22-playwright-audit
description: Executes the WCAG 2.2 Level AA Playwright & Microsoft Accessibility Insights Assessment suite (tests/a11y/wcag22.spec.ts), generates W3C EARL, SARIF, VPAT 2.5Rev INT, EU Model Accessibility Statement, and GitLab MR reports (scripts/generate-a11y-reports.mjs), and runs the Azure OpenAI semantic/multimodal critic (scripts/ai-a11y-critic.ts).
---

# Playwright WCAG 2.2 AA Assessment & AI Critic Workflow

Use this skill once `A11Y-TODO.md` has zero open `Critical` or `Serious` static blockers to run dynamic browser verification, extract Microsoft Accessibility Insights Assessment tables, evaluate semantic quality via Azure OpenAI, and generate compliance artifacts.

## Step 1: Pre-Flight & Environment Check
1. Inspect `A11Y-TODO.md`. If open `Critical` or `Serious` items exist and `--force` was not requested, stop and instruct the user to resolve static blockers first.
2. Verify target environment variables (apply defaults if unset):
   - `A11Y_BASE_URL` (default: `http://localhost:3000`)
   - `A11Y_ROUTES` (comma-separated routes, default: `/`)
   - `A11Y_REPORT_FORMAT` (`INT` | `EU` | `US` | `APAC`, default: `INT`)
3. Start the application preview server in the background if `A11Y_BASE_URL` is not already reachable.

## Step 2: Execute Playwright WCAG 2.2 AA Assessment (`tests/a11y/wcag22.spec.ts`)
Run `npx playwright test tests/a11y/wcag22.spec.ts` (note: do not abort the workflow if Playwright exits non-zero on violations, because report generation and AI critique must still run on the emitted artifacts).

This suite executes four integrated modules:
1. **`@axe-core/playwright` Scan:** Evaluates live DOM against `['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']`.
2. **Microsoft Accessibility Insights Instance Extraction (`tests/a11y/extractors/accessibility-insights.ts`):**
   - Captures Playwright `ariaSnapshot()` and extracts structured instance tables for **Tab Stops**, **Landmarks**, **Headings**, **Images**, and **Form Controls**.
   - Flags `2.1.2` keyboard traps during live `Tab` traversal, `1.3.1` missing `<main>` landmarks or skipped heading levels, `2.4.6` empty headings, and `3.3.1` `aria-invalid` fields lacking `aria-errormessage` / `aria-describedby`.
3. **WCAG 2.2 Behavioral Checks (`tests/a11y/checks/wcag22-behavioral.ts`):**
   - `2.4.11` (`focus-not-obscured`): Verifies focused elements are not 100% covered by `fixed`/`sticky` headers, footers, or banners.
   - `2.4.7` (`focus-visible-indicator`): Verifies focused interactive controls render a visible CSS outline, box-shadow, or border.
   - `2.5.8` (`target-size`): Verifies interactive targets meet `24x24` CSS px (accounting for inline-text and 24px spacing circle exceptions).
   - `1.4.12` (`text-spacing-clipping`): Injects W3C text-spacing overrides (`line-height: 1.5`, `letter-spacing: 0.12em`, `word-spacing: 0.16em`, `p margin-bottom: 2em`) and detects clipped containers.
   - `1.4.10` (`reflow-320px`): Resizes viewport to `320x568` and verifies `scrollWidth <= innerWidth`.
4. **Canonical Evidence Emission (`tests/a11y/reporters/earl-sarif-writer.ts`):**
   - Writes `reports/a11y-earl-results.json` (W3C EARL 1.0 JSON-LD covering all 55 WCAG 2.2 Level A & AA criteria).
   - Writes `reports/a11y-assessment-instances.json` (extracted Accessibility Insights tables).
   - Writes `reports/a11y-results.sarif` (OASIS SARIF v2.1.0 where `critical`/`serious` map to `"error"`).

## Step 3: Generate Compliance Statements & GitLab Artifacts (`scripts/generate-a11y-reports.mjs`)
Run `node scripts/generate-a11y-reports.mjs` to transform `reports/a11y-earl-results.json` into:
- **`reports/a11y-acr-vpat25-int.md`:** ITI VPAT® 2.5Rev International Edition (WCAG 2.2 Level A/AA tables + EN 301 549 & Revised Section 508 cross-reference). Criteria marked `earl:cantTell` remain **`Not Evaluated`**.
- **`reports/a11y-eu-statement.md`:** EU Model Accessibility Statement (Commission Implementing Decision (EU) 2018/1523 / EN 301 549 / EAA) with compliance status, non-accessible content list, pending manual criteria, feedback contact, and enforcement authority.
- **`reports/gl-accessibility.json`:** Pa11y-compatible JSON for GitLab's Merge Request `artifacts:reports:accessibility` widget.
- **`reports/a11y-junit.xml`:** JUnit XML for GitLab's Merge Request `artifacts:reports:junit` Tests tab.
- *(If `A11Y_REPORT_FORMAT` is `US` or `APAC`, additionally render the Section 508 or `JIS X 8341-3` / `AS EN 301 549` / `KWCAG 2.2` / `GIGW 3.0` matrix from `reports/a11y-earl-results.json`.)*

## Step 4: Run Azure OpenAI Multimodal & Semantic Critic (`scripts/ai-a11y-critic.ts`)
If `AZURE_OPENAI_ENDPOINT` is configured (authenticating via Microsoft Entra ID `DefaultAzureCredential` or `AZURE_OPENAI_API_KEY`):
1. Run `npx tsx scripts/ai-a11y-critic.ts`.
2. The critic reads `reports/a11y-assessment-instances.json` (attaching up to 5 local PNG/JPEG/WebP images per route when available) and evaluates via Zod Structured Outputs:
   - **`image-alt-text` (`1.1.1`):** Functional accuracy and conciseness of non-decorative image `alt` text.
   - **`ambiguous-link-label` (`2.4.4`):** Vague link labels (`"Learn more"`, `"Click here"`, duplicate link text) evaluated against `ariaSnapshot()` container context.
   - **`form-error-clarity` (`3.3.1`, `3.3.2`, `3.3.3`):** Actionability of error messages and field instructions.
3. Outputs are appended idempotently to `reports/a11y-earl-results.json` (`aiAssistedAssessment` & `aiAssistedNotes`) and `reports/a11y-acr-vpat25-int.md` (`<!-- AI-CRITIC-APPENDIX-START -->`) without changing VPAT `Not Evaluated` statuses.

## Step 5: Backlog Sync, Remediation & GitLab MR Summary
1. **Sync Deterministic Failures:** If `reports/a11y-results.sarif` contains any `"error"` results (`critical` or `serious`) not yet tracked in `A11Y-TODO.md`, append them under `## Open Findings` using their `[WCAG-<SC>|<ACT-Rule-ID>|<Rule-Slug>]` ID.
2. **Triage AI Semantic Findings:** Present any `POTENTIAL_DEFECT` items from `aiAssistedAssessment` to the developer with the critic's `suggestedFix`. Offer to promote confirmed defects into `A11Y-TODO.md` and patch the offending component files.
3. **GitLab CI Verification:** Confirm that `.gitlab-ci.yml` (`wcag22-a11y-gate`) runs `npm run a11y:audit` followed by `node scripts/post-gitlab-mr-summary.mjs` (when `CI_MERGE_REQUEST_IID` and `GITLAB_A11Y_BOT_TOKEN` are set) and enforces exit code `1` only on open `Critical` or `Serious` deterministic findings.
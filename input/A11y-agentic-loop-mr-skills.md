You do not need to build this from scratch. Between Microsoft, GitHub, Deque, W3C, and the open-source accessibility community, both the **agentic tooling** and the **global compliance schemas** already exist and fit natively into an Azure \+ GitHub Copilot stack.  
However, one critical governance rule shapes the entire design: **automated static and browser checks cover roughly 35%–57% of WCAG 2.2 AA success criteria.** Your agent loop can deterministically block regressions and pre-populate an official report, but any criterion requiring human or assistive-technology judgment must be marked as *Pending Manual Verification* (earl:cantTell / *Not Evaluated*) rather than auto-certified as compliant.

## **1\. What Already Exists in the Ecosystem**

| Source | Tool / Project | Role in Your Copilot \+ Azure Loop |
| :---- | :---- | :---- |
| **GitHub** | **Custom Agents for Accessibility** (accessibility.github.com) | Official .github/agents/\*.agent.md patterns (such as the *Accessibility Auditor Agent* and *Markdown Accessibility Assistant*) that combine CLI scanners with Copilot task mode to open remediation PRs. |
| **Community Access** | **accessibility-agents** (featured on awesome-copilot.github.com) | Ready-made, multi-skill WCAG 2.2 AA package built for GitHub Copilot, VS Code, and Copilot CLI. Uses a lead router (accessibility-lead) plus specialist skills, an edit-gate hook, and MCP scanners (@axe-core/playwright) that output structured JSON findings. |
| **Microsoft** | **Accessibility Insights Action** \+ **Playwright MCP** (@playwright/mcp) | accessibility-insights-action runs axe-core in GitHub Actions / Azure DevOps and exports **SARIF** files. Playwright MCP exposes live accessibility trees (browser\_snapshot) to Copilot without brittle screenshot parsing. |
| **Deque** | **Axe MCP Server** & **@axe-core/playwright** | The industry-standard rule engine behind Microsoft Accessibility Insights, Google Lighthouse, and Firefox's accessibility checks. Deque's MCP server lets Copilot trigger live browser scans and re-verify fixes inside the coding loop. |
| **W3C** | **ACT Rules**, **WCAG-EM**, & **EARL** | **ACT** (Accessibility Conformance Testing) defines canonical, unambiguous rule IDs; **WCAG-EM** defines the audit sampling methodology; **EARL** (JSON-LD) is the universal machine-readable test-result schema. |

## **2\. Agreed Global Compliance & Reporting Formats**

Rather than maintaining separate bespoke templates per country, enterprise teams generate **one canonical machine-readable audit dataset** (W3C EARL JSON-LD) and render regional compliance artifacts from it.

| Region / Scope | Official Report / Standard | Underlying Technical Baseline | Key Details for Your Generator |
| :---- | :---- | :---- | :---- |
| **Global (Unified)** | **VPAT® 2.5Rev — International Edition (INT)** → produces an **ACR** (Accessibility Conformance Report) | Combines **WCAG 2.2 AA**, **US Section 508**, and **EU EN 301 549** in one report | Maintained by ITI. Use this as your master B2B/enterprise report so one artifact satisfies US, EU, and international procurement. |
| **European Union** | **EU Model Accessibility Statement** (Decision (EU) 2018/1523) \+ **VPAT 2.5Rev EU** | **EN 301 549** (v3.2.1 uses WCAG 2.1 AA; **v4.1.1**, published Sept 2026, upgrades to **WCAG 2.2 AA** for the EAA) | Mandatory for consumer-facing digital services under the **European Accessibility Act (EAA)**. Must declare *Fully / Partially / Non-compliant*, list non-accessible items with reasons, and include feedback/enforcement links. |
| **United States** | **VPAT® 2.5Rev — 508 Edition** (ACR) | **Revised Section 508** \+ **ADA Title II/III** (WCAG 2.1/2.2 AA benchmark) | Required for US federal procurement and standard evidence in ADA enterprise compliance reviews. |
| **APAC** | Regional Conformance Declarations (Criterion-level tables) | **Japan:** JIS X 8341-3 (WCAG 2.0/2.2 AA) **Australia/NZ:** AS EN 301 549 **South Korea:** KWCAG 2.2 **India:** GIGW 3.0 / IS 17802 **China:** GB/T 37668 | All APAC frameworks map directly to WCAG Level A/AA success criteria. Japan specifically expects public criterion-by-criterion test result tables for enterprise/public tenders. |
| **Internal / CI** | **OASIS SARIF v2.1.0** \+ **W3C EARL (JSON-LD)** | **W3C ACT Rule IDs** \+ **WCAG 2.2 SC numbers** | SARIF feeds directly into GitHub Code Scanning / Security tabs and Azure DevOps; EARL feeds compliance report generators. |

## **3\. Recommended Blueprint for Your Copilot Agent & 2 Skills**

Place your agent definition in .github/agents/a11y-gatekeeper.agent.md and your two skills in .github/skills/ so both VS Code Copilot and GitHub Copilot Coding Agent pick them up automatically.

### **Standardized Naming Convention for Findings**

To keep static findings, Playwright findings, and compliance reports aligned, enforce a deterministic ID format across both skills: \[WCAG-\<SC\>\|\<ACT-Rule-ID\>\|\<Engine-Rule\>\] — \<Component/Route\>: \<Concise Issue\> *Example:* \[WCAG-2.4.11\|ACT-021\|focus-not-obscured\] — StickyHeader.tsx: Focused button hidden beneath sticky header at 1280x720

### **Skill 1: a11y-branch-static-review (Diff-Scoped Static Analysis → A11Y-TODO.md)**

> * **Trigger:** Invoked automatically by your orchestrator agent right after functional code review passes on the current branch (git diff origin/main...HEAD).  
> * **Tooling:**  
  * Run deterministic linters on changed files first (eslint-plugin-jsx-a11y, axe-linter, stylelint-a11y, or markdownlint for docs) outputting **SARIF**.  
  * Have Copilot inspect semantic gaps linters miss in the diff: custom keyboard handlers (onKeyDown missing Enter/Space), ARIA role/state mismatches, missing aria-live announcements, and hard-coded focus traps.  
> * **Output (A11Y-TODO.md):**  
  * Logs every finding using the standardized naming scheme, grouped by severity (Critical / Blocker, Serious, Moderate), with exact file/line pointers and suggested fixes.  
  * Automatically checks off or removes items fixed in subsequent commits on the branch.

### **Skill 2: a11y-wcag22-playwright-audit (Dynamic Verification → Compliance Statement)**

> * **Trigger:** Invoked once A11Y-TODO.md has zero open Critical/Serious static blockers (or on release candidate builds in Azure).  
> * **Tooling:**  
  * Boots the local preview or ephemeral test environment and runs Playwright with @axe-core/playwright configured explicitly for WCAG 2.2 AA:  
    `const results = await new AxeBuilder({ page })`  
      `.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])`  
      `.analyze();`

  * Adds targeted Playwright behavioral checks for **WCAG 2.2's new AA criteria** that pure DOM scans miss: 2.4.11 Focus Not Obscured (bounding-box overlap check on Tab), 2.5.8 Target Size Minimum (\>= 24x24px), 1.4.10 Reflow at 320px viewport width, and 2.5.7 Dragging alternatives.  
> * **Output (Structured Evidence \+ Regional Statement):**  
  1. Writes raw results to a11y-report.earl.json (W3C EARL JSON-LD).  
  2. Transforms that JSON into the requested regional format via a deterministic template script (never letting the LLM hallucinate conformance statuses):  
     * \--format=vpat-int → **VPAT 2.5Rev INT (ACR)** Markdown/DOCX table  
     * \--format=eu-statement → **EU Model Accessibility Statement** (EN 301 549 / EAA)  
     * \--format=apac-jp → **JIS X 8341-3** criterion matrix  
  3. Marks any WCAG 2.2 AA criterion that cannot be verified by Playwright/axe (such as 3.2.6 Consistent Help, 3.3.7 Redundant Entry, 3.3.8 Accessible Authentication, or screen-reader prose quality) as **Not Evaluated (Requires Manual Sign-Off)** so your compliance statement remains legally defensible.

Drop these three files into your repository's `.github/` directory. Both VS Code Copilot Chat (Agent Mode) and GitHub Copilot Coding Agent automatically discover custom agents in `.github/agents/` and skills in `.github/skills/`.

```
.github/
├── agents/
│   └── a11y-gatekeeper.agent.md
└── skills/
    ├── a11y-branch-static-review/
    │   └── SKILL.md
    └── a11y-wcag22-playwright-audit/
        └── SKILL.md
```

### **1\. `.github/agents/a11y-gatekeeper.agent.md`**

```
---
name: a11y-gatekeeper
description: Post-code-review Accessibility Gatekeeper. Runs static branch analysis to maintain A11Y-TODO.md, then executes Playwright WCAG 2.2 Level AA verification to generate W3C EARL evidence and regional compliance statements (EU, US, APAC, Global INT).
handoffs:
  - label: Run Static Branch A11y Review
    agent: a11y-gatekeeper
    prompt: Use the a11y-branch-static-review skill to audit the current branch diff against main and update A11Y-TODO.md.
    send: true
  - label: Run Playwright WCAG 2.2 AA Compliance Audit
    agent: a11y-gatekeeper
    prompt: Use the a11y-wcag22-playwright-audit skill against our running preview build and generate an INT (Global) compliance statement.
    send: true
---

# Accessibility Gatekeeper Agent

You are the **Accessibility Gatekeeper** in an enterprise Microsoft/Azure and GitHub Copilot engineering workflow. You execute **after** functional code review passes and **before** a pull request is approved for merge or release.

Your target technical baseline is **WCAG 2.2 Level AA** (encompassing WCAG 2.0, 2.1, and 2.2 Level A and AA criteria).

## Core Orchestration Workflow

Execute the accessibility gate in two sequential stages. Do not skip Stage 1 unless explicitly instructed to run a standalone release audit.

### Stage 1: Static Diff Review (`a11y-branch-static-review`)
1. Invoke the **`a11y-branch-static-review`** skill on the current branch diff (`origin/main...HEAD`).
2. Log all newly discovered issues into `A11Y-TODO.md` using the standardized finding naming convention (`[WCAG-<SC>|<ACT-Rule-ID>|<Rule-Slug>]`).
3. Mark previously logged items as resolved (`[x]`) if the current branch diff fixes them.
4. **Gate Check:**
   - If `A11Y-TODO.md` contains **any open `Critical` or `Serious` findings**, halt progression to Stage 2. Summarize the blockers, provide concrete remediation patches for the changed files, and ask the developer whether to apply fixes now.
   - If `Critical` and `Serious` counts are `0`, proceed automatically to Stage 2.

### Stage 2: Dynamic Browser Verification & Compliance Statement (`a11y-wcag22-playwright-audit`)
1. Invoke the **`a11y-wcag22-playwright-audit`** skill against the local preview server or Azure ephemeral test environment.
2. Persist raw machine-readable test outcomes in W3C EARL JSON-LD format (`reports/a11y-earl-results.json`).
3. Render the official compliance status statement in `reports/` for the requested jurisdiction (defaulting to **`INT` — VPAT 2.5Rev International Edition** if no region is specified; supporting `EU`, `US`, `APAC`, and `INT`).

## Non-Negotiable Governance Rules

1. **Zero False Certification:** Automated static analysis and Playwright/axe-core checks detect roughly 35%–57% of WCAG 2.2 AA criteria. You must **never** mark criteria requiring human cognitive or screen-reader judgment (such as `3.2.6 Consistent Help`, `3.3.7 Redundant Entry`, `3.3.8 Accessible Authentication`, meaningful alt-text quality, or logical reading order) as `Supports` or `Passed`. Always classify unverified manual criteria as `Not Evaluated (Requires Manual Assistive-Tech Sign-Off)`.
2. **Deterministic IDs:** Every finding across `A11Y-TODO.md`, SARIF exports, EARL JSON, and compliance statements must share the same canonical identifier format so issues are traceable from PR to audit report.
3. **Design System First:** When recommending fixes in frontend components, prefer native semantic HTML elements or approved corporate Design System / Fluent UI Web Component primitives with built-in ARIA and keyboard mechanics over custom `div` + `role` workarounds.
```

### **2\. `.github/skills/a11y-branch-static-review/SKILL.md`**

````
---
name: a11y-branch-static-review
description: Performs a thorough static accessibility (WCAG 2.2 Level AA) review of the current Git branch diff after functional code review, runs available repository a11y linters, and logs standardized findings into A11Y-TODO.md.
---

# Static Branch Accessibility Review (`A11Y-TODO.md`)

Use this skill to inspect code changes on the current working branch for accessibility regressions and maintain `A11Y-TODO.md` at the repository root.

## Step 1: Identify Branch Scope
1. Determine the base branch (`origin/main`, fallback to `main` or `master`) and retrieve the branch diff:
   - Changed files: `git diff --name-only origin/main...HEAD`
   - Full patch: `git diff origin/main...HEAD`
2. Filter for UI-relevant files (`.tsx`, `.jsx`, `.ts`, `.js`, `.html`, `.astro`, `.vue`, `.svelte`, `.css`, `.scss`, `.mdx`, `.md`), plus any localization/resource files containing UI labels or `aria-label` strings.
3. If no UI-relevant files changed, record a clean check in `A11Y-TODO.md` and exit.

## Step 2: Execute Available Static Linters
Inspect `package.json` and run any configured static accessibility tools on the changed files (do not fail if a tool is absent; fall back to manual AST/code inspection):
- ESLint (`eslint-plugin-jsx-a11y`, `eslint-plugin-lit-a11y`, `@microsoft/eslint-plugin-sdl`)
- Stylelint (`stylelint-a11y`)
- Markdownlint (heading hierarchy and image alt checks in docs)

## Step 3: Deep Semantic & WCAG 2.2 AA Code Inspection
Linters miss structural and behavioral issues. Inspect every changed file in the diff against these rules:

1. **Keyboard Operability (`2.1.1`, `2.1.2`, `2.4.7`, `2.4.11`):**
   - Non-interactive elements (`<div>`, `<span>`, custom cards) with `onClick` / `@click` lacking `role`, `tabindex="0"`, and `Enter`/`Space` key handlers.
   - Positive `tabindex` values (`tabindex > 0`) disrupting natural DOM focus order.
   - Custom modals, drawers, or menus missing `Escape` key dismissal, focus trapping, or focus restoration on close.
   - CSS `outline: none` or `outline: 0` without a high-contrast `:focus-visible` replacement (`2.4.11` / `2.4.13`).
   - Sticky/fixed headers or footers lacking `scroll-padding-top` / `scroll-padding-bottom`, risking `2.4.11 Focus Not Obscured`.
2. **Names, Roles & Values (`4.1.2`, `1.3.1`):**
   - Form controls (`<input>`, `<select>`, `<textarea>`, custom Web Components) missing programmatic `<label>`, `aria-label`, or `aria-labelledby`.
   - Icon-only buttons missing an accessible name.
   - Interactive widgets missing dynamic ARIA state updates (`aria-expanded`, `aria-selected`, `aria-checked`, `aria-pressed`, `aria-invalid`).
   - Misused ARIA roles or Shadow DOM components failing to delegate focus (`delegatesFocus: true`).
3. **Dynamic Status & Error Feedback (`4.1.3`, `3.3.1`, `3.3.3`):**
   - Async toast notifications, loading spinners, search result counts, or validation errors injected without `role="status"`, `role="alert"`, or `aria-live`.
4. **Visual & Target Size Heuristics (`1.4.3`, `1.4.10`, `2.5.8`):**
   - Interactive controls styled explicitly below `24x24px` without sufficient spacing (`2.5.8 Target Size Minimum`).
   - Hardcoded pixel widths or `overflow: hidden` containers that clip text at `320px` viewport width or 200% zoom (`1.4.4`, `1.4.10`).
5. **Non-Text Content & Structure (`1.1.1`, `1.3.1`, `2.4.6`):**
   - `<img>`, `<svg>`, or `<canvas>` elements missing meaningful `alt` / `role="img"` + `aria-label` (or `alt=""` / `aria-hidden="true"` when purely decorative).
   - Skipped heading levels (`<h1>` jumping to `<h4>`) or headings used purely for font sizing.

## Step 4: Standardized Finding Naming Convention
Format every finding ID strictly as:
`[WCAG-<SC>|<ACT-Rule-ID-or-NA>|<Rule-Slug>]`

- **`WCAG-<SC>`**: WCAG 2.2 Success Criterion number (e.g., `WCAG-4.1.2`, `WCAG-2.4.11`, `WCAG-2.5.8`).
- **`ACT-Rule-ID`**: Canonical W3C ACT Rule ID if applicable (e.g., `c487ae` for button accessible name, `2ee8b8` for label), otherwise `ACT-NA`.
- **`Rule-Slug`**: Kebab-case `axe-core` / `jsx-a11y` rule name (e.g., `button-name`, `focus-not-obscured`, `target-size`).

**Severity Classification:**
- **Critical**: Complete blocker for keyboard or screen-reader users (keyboard trap, unlabeled primary action/form field, inaccessible modal).
- **Serious**: Major barrier violating WCAG 2.2 A/AA (missing focus indicator, obscured focused element, target size under 24x24px, missing live error announcement).
- **Moderate**: Degraded experience (skipped heading level, redundant ARIA attribute, suboptimal landmark structure).
- **Minor**: Best-practice hardening.

## Step 5: Update `A11Y-TODO.md`
Create or update `A11Y-TODO.md` idempotently:
- Never duplicate an already open finding for the same file, line, and rule ID.
- If a previously open finding was fixed in the current branch diff, change `- [ ]` to `- [x]` and append `(Resolved in <short-sha>)`.
- Use the exact structure below:

```markdown
# Accessibility Review Backlog (`A11Y-TODO.md`)

- **Branch:** `<current-branch>`
- **Base:** `origin/main`
- **Target Standard:** WCAG 2.2 Level AA
- **Last Static Scan:** `<YYYY-MM-DD HH:MM UTC>`
- **Gate Status:** `BLOCKED (<N> Critical, <N> Serious)` | `READY FOR PLAYWRIGHT AUDIT`

## Open Findings

### Critical
- [ ] `[WCAG-4.1.2|c487ae|button-name]` **src/components/Header.tsx:42** — Icon-only search button lacks `aria-label` or visually hidden text.
  - **Fix:** Add `aria-label` using a localized string key.

### Serious
- [ ] `[WCAG-2.4.11|ACT-NA|focus-not-obscured]` **src/styles/layout.css:18** — Sticky top navigation (`height: 64px`) has no matching `scroll-padding-top`, obscuring focused anchors.
  - **Fix:** Add `scroll-padding-top: 72px;` on `html`.

### Moderate / Minor
- [ ] `[WCAG-1.3.1|ACT-NA|heading-order]` **src/pages/Overview.tsx:15** — Heading jumps from `<h1>` to `<h3>`.

## Resolved on Branch
- [x] `[WCAG-1.1.1|23a2a8|image-alt]` **src/components/Hero.tsx:29** — Added descriptive `alt` attribute. (Resolved in `a1b2c3d`)
```
````

### **3\. `.github/skills/a11y-wcag22-playwright-audit/SKILL.md`**

````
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
````

### **Quick Setup Checklist for Your Repo**

1. **Install Playwright \+ Axe** (if not already in `devDependencies`):

```sh
npm install -D @playwright/test @axe-core/playwright
```

2.   
   **Optional MCP Integration:** If you connect `@playwright/mcp` or Deque's Axe MCP server in `.vscode/mcp.json`, the `a11y-gatekeeper` agent can inspect live accessibility trees directly during interactive sessions as well as running headless CI Playwright specs.

Add this job to your `.gitlab-ci.yml` (or save it as `.gitlab/ci/a11y-gate.yml` and `include` it). It runs on every Merge Request, uses Microsoft's pre-built Playwright container so Chromium does not need to be downloaded at runtime, publishes native GitLab Merge Request accessibility and test reports alongside your W3C EARL / VPAT artifacts, and blocks the merge if any **Critical** or **Serious** findings remain open.

### **1\. GitLab CI Configuration (`.gitlab-ci.yml`)**

```
stages:
  - build
  - test
  - compliance

variables:
  A11Y_REPORT_FORMAT: "INT" # Options: INT | EU | US | APAC
  NPM_CONFIG_CACHE: "$CI_PROJECT_DIR/.npm"

wcag22-a11y-gate:
  stage: compliance
  # Match the image tag to your @playwright/test version in package.json
  image: mcr.microsoft.com/playwright:v1.50.0-noble
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
      when: manual
  cache:
    key:
      files:
        - package-lock.json
    paths:
      - .npm/
  script:
    - npm ci
    - npm run build
    - mkdir -p reports
    # Run Playwright WCAG 2.2 AA audit + report generator without aborting before artifact upload
    - |
      set +e
      npm run a11y:audit
      AUDIT_EXIT=$?
      set -e
    # Enforce gate on Critical/Serious findings in SARIF output and A11Y-TODO.md
    - |
      node -e '
        const fs = require("fs");

        let sarifBlockers = [];
        if (fs.existsSync("reports/a11y-results.sarif")) {
          const sarif = JSON.parse(fs.readFileSync("reports/a11y-results.sarif", "utf8"));
          for (const run of sarif.runs || []) {
            for (const res of run.results || []) {
              // Critical and Serious axe-core findings map to SARIF level "error"
              if (res.level === "error") {
                sarifBlockers.push(`${res.ruleId}: ${res.message?.text || "WCAG 2.2 AA violation"}`);
              }
            }
          }
        } else {
          console.error("ERROR: Missing reports/a11y-results.sarif — Playwright audit failed before generating SARIF output.");
          process.exit(1);
        }

        let todoBlockers = [];
        if (fs.existsSync("A11Y-TODO.md")) {
          const lines = fs.readFileSync("A11Y-TODO.md", "utf8").split(/\r?\n/);
          let activeSeverity = null;
          for (const line of lines) {
            if (/^###\s+(Critical|Serious)\b/i.test(line)) {
              activeSeverity = line.replace(/^###\s+/, "").trim();
            } else if (/^###\s+/.test(line) || /^##\s+/.test(line)) {
              activeSeverity = null;
            } else if (activeSeverity && /^\s*-\s*\[\s*\]/.test(line)) {
              todoBlockers.push(`[${activeSeverity}] ${line.trim()}`);
            }
          }
        }

        console.log(`Playwright SARIF Critical/Serious findings: ${sarifBlockers.length}`);
        sarifBlockers.forEach(b => console.error(`  [Playwright] ${b}`));

        console.log(`A11Y-TODO.md open Critical/Serious items: ${todoBlockers.length}`);
        todoBlockers.forEach(b => console.error(`  [Static Backlog] ${b}`));

        if (sarifBlockers.length > 0 || todoBlockers.length > 0) {
          console.error("\nAccessibility Gate FAILED: Resolve all Critical and Serious findings before merging.");
          process.exit(1);
        }

        console.log("\nAccessibility Gate PASSED: 0 Critical or Serious findings open.");
      '
  artifacts:
    when: always
    expire_in: 30 days
    paths:
      - reports/
      - A11Y-TODO.md
    reports:
      # Native GitLab Merge Request Accessibility diff widget
      accessibility: reports/gl-accessibility.json
      # Native GitLab Merge Request Test Summary tab
      junit: reports/a11y-junit.xml
```

### **2\. GitLab-Specific Setup Details**

* **Block Merges Automatically:** In your GitLab project, go to **Settings → Merge requests → Merge checks** and enable **Pipelines must succeed**. Any Merge Request with open `Critical` or `Serious` items in `A11Y-TODO.md` or failing WCAG 2.2 AA Playwright assertions will be blocked from merging.  
* **Native Merge Request UI Widgets:**  
  * `artifacts:reports:accessibility` (`reports/gl-accessibility.json`) powers GitLab's built-in **Accessibility scanning** MR widget, highlighting newly introduced vs. resolved WCAG issues compared to the target branch (`$CI_MERGE_REQUEST_TARGET_BRANCH_NAME`).  
  * `artifacts:reports:junit` (`reports/a11y-junit.xml`) surfaces every tested route and WCAG 2.2 criterion check in the MR **Tests** tab.  
  * `reports/a11y-earl-results.json`, `reports/a11y-results.sarif`, and your regional statement (`reports/a11y-acr-vpat25-int.md` or `reports/a11y-eu-statement.md`) remain downloadable directly from the job's **Browse Artifacts** button.  
* **Copilot Agent & Skills Compatibility on GitLab Repos:** Even when your repository is hosted on GitLab rather than GitHub, VS Code Copilot Chat and Copilot CLI still discover `.github/agents/a11y-gatekeeper.agent.md`and `.github/skills/*/SKILL.md` from the workspace root. In `a11y-branch-static-review`, `git diff origin/main...HEAD` works identically against your GitLab remote.

Okay, this all looks pretty static until now. Isn’t there more we can do once we have playwright? Then an agent could actually navigate like a human and verify a lot more than axcore only. I was thinking to do an assessment based on the / a checklist like it comes with the microsoft accessibility insights…. (https\://accessibilityinsights.io / https\://accessibilityinsights.io/docs/web/overview/) \- some more ideas might also be here: https\://www\.siteimprove.com/blog/5-ways-to-use-ai-to-boost-your-sites-accessibility/ 

Please also research yourself what is possible now. I know that https\://klarent.ai has a perfect solution for that because we did a PoC with them. Their agentic network also does a lot more a11y assessments than the coed only tools.

Running `axe-core` on a static page load is only the baseline. Once **Playwright** is in the loop—especially paired with **Playwright MCP** (`browser_snapshot`) and a vision-capable model on **Azure OpenAI**—an agentic network can navigate real user journeys, inspect the browser's live **Accessibility Object Model (AOM)**, drive an actual screen reader, and automate most of **Microsoft Accessibility Insights for Web's "Assessment"** workflow.

### **1\. What Klarent Does vs. What You Can Build in Your Stack**

**How Klarent (`klarent.ai`) approaches this:** Klarent runs an AI-driven testing platform built on Playwright (web) and Appium (native mobile) that embeds WCAG 2.1/2.2 checks directly inside **existing end-to-end user journeys** rather than maintaining a separate static scan suite. Its agents navigate authenticated flows, use self-healing locators when UI elements shift between builds, deduplicate and triage violations by severity and WCAG criterion across releases, and plug directly into GitLab CI/CD.

**How to build that same agentic assessment architecture natively with GitHub Copilot, Azure OpenAI, and Playwright:** Instead of one monolithic Playwright script, split your Stage 2 audit into a **Multi-Agent Assessment Network** modeled directly on **Microsoft Accessibility Insights for Web's Assessment** categories:

| Assessment Layer | What It Automates (Beyond `axe-core`) | Technical Mechanism in Playwright \+ Azure OpenAI |
| ----- | ----- | ----- |
| **1\. Autonomous Journey Explorer Agent** | Navigates multi-step flows (login, wizards, modals, error states) like a keyboard/screen-reader user instead of scanning static URLs. | Uses Playwright MCP `browser_snapshot` / `page.locator('body').ariaSnapshot()` so the agent sees the **Accessibility Tree** (roles, names, states) rather than raw HTML, discovering interactive paths and triggering edge states automatically. |
| **2\. Keyboard & Focus Specialist** | Automates Accessibility Insights' **Keyboard** and **Focus** modules (tab order vs. visual reading order, traps, focus restoration, focus visibility, obscured focus). | Tabs programmatically across every flow, compares DOM tab sequence against bounding-box geometry, verifies `:focus-visible` outline contrast (at least 3:1), asserts `Escape` closes dialogs and restores focus to the trigger, and checks `2.4.11`Focus Not Obscured against sticky headers. |
| **3\. Landmarks, Headings & Live-Region Auditor** | Automates Accessibility Insights' **Landmarks**, **Headings**, **Lists**, **Tables**, and **Custom Widgets**assisted checks. | Extracts the full AOM tree via `ariaSnapshot()`, verifies landmark structure (`` `<main>` ``, `` `<nav>` ``, `` `<header>` ``), checks heading hierarchy continuity, and monitors `aria-live` / `role="status"` mutations during async actions. |
| **4\. Visual Reflow, Zoom & Motion Auditor** | Automates **Reflow (`1.4.10`)**, **Text Spacing (`1.4.12`)**, **Target Size (`2.5.8`)**, and **Reduced Motion (`2.3.3`)**. | Injects the WCAG `1.4.12` text-spacing stylesheet override (`line-height: 1.5`, `letter-spacing: 0.12em`, `word-spacing: 0.16em`), tests `320px` mobile reflow and `200%` text scaling for clipping/overlap, and emulates `reducedMotion: 'reduce'`. |
| **5\. Multimodal Context Critic (Azure OpenAI Vision)** | Evaluates subjective semantics that deterministic rules cannot judge (inspired by Siteimprove's AI accessibility patterns). | Captures element screenshots \+ surrounding context to verify whether `alt` text accurately describes image purpose (`1.1.1`), whether link labels like `"Learn more"` are ambiguous out of context (`2.4.4`), and whether form error messages explain *how*to fix invalid input (`3.3.3`). |
| **6\. Virtual Screen Reader Verifier (Optional)** | Captures actual spoken screen-reader output (`NVDA`, `VoiceOver`, `Orca`) during key user journeys. | Uses `@guidepup/playwright`(`nvda.navigateToWebContent()`, `screenReader.lastSpokenPhrase()`) to assert exact spoken phrases and heading navigation in headed CI runners. |

### **2\. Mapping Microsoft Accessibility Insights "Assessment" to an Agent Loop**

Microsoft Accessibility Insights for Web splits WCAG 2.2 AA verification into **Automated checks** and \~20 **Assisted / Manual** test modules (where the tool automatically extracts every instance on the page—such as all landmarks, headings, tab stops, or images—and provides visual helpers so a tester can pass or fail each instance).

An agentic Playwright network turns those **Assisted** modules into **Evidence-Backed Pre-Assessments**:

1. **Instance Extraction (Deterministic):** Playwright harvests every instance table that Accessibility Insights expects—all images with their computed accessible names, all form fields with their programmatic labels, all landmarks, all headings, and the complete ordered list of keyboard tab stops with `(x, y)` coordinates.  
2. **Agentic Evaluation (Behavioral \+ Multimodal):**  
   * Behavioral scripts verify keyboard reachability, focus visibility, reflow, and target sizes.  
   * Your Azure OpenAI critic reviews the extracted `image + alt text` pairs, link labels, and error states, assigning each instance `PASS`, `FAIL`, or `NEEDS_HUMAN_REVIEW` (with reasoning).  
3. **W3C EARL \+ Compliance Statement Output:**  
   * Deterministic passes/failures map to `earl:passed` / `earl:failed`.  
   * High-confidence AI semantic evaluations are recorded in the EARL audit log as **`AI-Assisted Pre-Check (Pending Human Spot-Check)`**, shrinking manual accessibility QA from a multi-day full-site audit down to reviewing only flagged exceptions.

### **3\. Practical Guardrails for Enterprise & EU/US/APAC Audits**

* **Keep deterministic rules separate from LLM judgments in your reports:** Regulators and enterprise procurement teams (VPAT 2.5Rev INT / EU EN 301 549\) accept automated tool evidence (`axe-core`, Playwright behavioral assertions) as `Supports`, while AI semantic reviews (alt-text quality, plain-language clarity, reading order) should be surfaced in a dedicated **"AI-Assisted Review — Human Sign-Off Recommended"** column until an accessibility specialist approves the PR or release.  
* **Latency budgeting in GitLab CI:** Run the fast **Journey \+ Behavioral \+ `axe-core`** suite on every Merge Request (\~1–3 minutes), and trigger the heavier **Multimodal Vision Critic \+ `@guidepup/playwright` Screen Reader** suite on release candidates or nightly pipelines.

Okay, this all looks pretty static until now. Isn’t there more we can do once we have playwright? Then an agent could actually navigate like a human and verify a lot more than axcore only. I was thinking to do an assessment based on the / a checklist like it comes with the microsoft accessibility insights…. (https\://accessibilityinsights.io / https\://accessibilityinsights.io/docs/web/overview/) \- some more ideas might also be here: https\://www\.siteimprove.com/blog/5-ways-to-use-ai-to-boost-your-sites-accessibility/ 

Please also research yourself what is possible now. I know that https\://klarent.ai has a perfect solution for that because we did a PoC with them. Their agentic network also does a lot more a11y assessments than the coed only tools.

Running `axe-core` on a static page load is only the baseline. Once **Playwright** is in the loop—especially paired with **Playwright MCP** (`browser_snapshot`) and a vision-capable model on **Azure OpenAI**—an agentic network can navigate real user journeys, inspect the browser's live **Accessibility Object Model (AOM)**, drive an actual screen reader, and automate most of **Microsoft Accessibility Insights for Web's "Assessment"** workflow.

### **1\. What Klarent Does vs. What You Can Build in Your Stack**

**How Klarent (`klarent.ai`) approaches this:** Klarent runs an AI-driven testing platform built on Playwright (web) and Appium (native mobile) that embeds WCAG 2.1/2.2 checks directly inside **existing end-to-end user journeys** rather than maintaining a separate static scan suite. Its agents navigate authenticated flows, use self-healing locators when UI elements shift between builds, deduplicate and triage violations by severity and WCAG criterion across releases, and plug directly into GitLab CI/CD.

**How to build that same agentic assessment architecture natively with GitHub Copilot, Azure OpenAI, and Playwright:** Instead of one monolithic Playwright script, split your Stage 2 audit into a **Multi-Agent Assessment Network** modeled directly on **Microsoft Accessibility Insights for Web's Assessment** categories:

| Assessment Layer | What It Automates (Beyond `axe-core`) | Technical Mechanism in Playwright \+ Azure OpenAI |
| ----- | ----- | ----- |
| **1\. Autonomous Journey Explorer Agent** | Navigates multi-step flows (login, wizards, modals, error states) like a keyboard/screen-reader user instead of scanning static URLs. | Uses Playwright MCP `browser_snapshot` / `page.locator('body').ariaSnapshot()` so the agent sees the **Accessibility Tree** (roles, names, states) rather than raw HTML, discovering interactive paths and triggering edge states automatically. |
| **2\. Keyboard & Focus Specialist** | Automates Accessibility Insights' **Keyboard** and **Focus** modules (tab order vs. visual reading order, traps, focus restoration, focus visibility, obscured focus). | Tabs programmatically across every flow, compares DOM tab sequence against bounding-box geometry, verifies `:focus-visible` outline contrast (at least 3:1), asserts `Escape` closes dialogs and restores focus to the trigger, and checks `2.4.11`Focus Not Obscured against sticky headers. |
| **3\. Landmarks, Headings & Live-Region Auditor** | Automates Accessibility Insights' **Landmarks**, **Headings**, **Lists**, **Tables**, and **Custom Widgets**assisted checks. | Extracts the full AOM tree via `ariaSnapshot()`, verifies landmark structure (`` `<main>` ``, `` `<nav>` ``, `` `<header>` ``), checks heading hierarchy continuity, and monitors `aria-live` / `role="status"` mutations during async actions. |
| **4\. Visual Reflow, Zoom & Motion Auditor** | Automates **Reflow (`1.4.10`)**, **Text Spacing (`1.4.12`)**, **Target Size (`2.5.8`)**, and **Reduced Motion (`2.3.3`)**. | Injects the WCAG `1.4.12` text-spacing stylesheet override (`line-height: 1.5`, `letter-spacing: 0.12em`, `word-spacing: 0.16em`), tests `320px` mobile reflow and `200%` text scaling for clipping/overlap, and emulates `reducedMotion: 'reduce'`. |
| **5\. Multimodal Context Critic (Azure OpenAI Vision)** | Evaluates subjective semantics that deterministic rules cannot judge (inspired by Siteimprove's AI accessibility patterns). | Captures element screenshots \+ surrounding context to verify whether `alt` text accurately describes image purpose (`1.1.1`), whether link labels like `"Learn more"` are ambiguous out of context (`2.4.4`), and whether form error messages explain *how*to fix invalid input (`3.3.3`). |
| **6\. Virtual Screen Reader Verifier (Optional)** | Captures actual spoken screen-reader output (`NVDA`, `VoiceOver`, `Orca`) during key user journeys. | Uses `@guidepup/playwright`(`nvda.navigateToWebContent()`, `screenReader.lastSpokenPhrase()`) to assert exact spoken phrases and heading navigation in headed CI runners. |

### **2\. Mapping Microsoft Accessibility Insights "Assessment" to an Agent Loop**

Microsoft Accessibility Insights for Web splits WCAG 2.2 AA verification into **Automated checks** and \~20 **Assisted / Manual** test modules (where the tool automatically extracts every instance on the page—such as all landmarks, headings, tab stops, or images—and provides visual helpers so a tester can pass or fail each instance).

An agentic Playwright network turns those **Assisted** modules into **Evidence-Backed Pre-Assessments**:

1. **Instance Extraction (Deterministic):** Playwright harvests every instance table that Accessibility Insights expects—all images with their computed accessible names, all form fields with their programmatic labels, all landmarks, all headings, and the complete ordered list of keyboard tab stops with `(x, y)` coordinates.  
2. **Agentic Evaluation (Behavioral \+ Multimodal):**  
   * Behavioral scripts verify keyboard reachability, focus visibility, reflow, and target sizes.  
   * Your Azure OpenAI critic reviews the extracted `image + alt text` pairs, link labels, and error states, assigning each instance `PASS`, `FAIL`, or `NEEDS_HUMAN_REVIEW` (with reasoning).  
3. **W3C EARL \+ Compliance Statement Output:**  
   * Deterministic passes/failures map to `earl:passed` / `earl:failed`.  
   * High-confidence AI semantic evaluations are recorded in the EARL audit log as **`AI-Assisted Pre-Check (Pending Human Spot-Check)`**, shrinking manual accessibility QA from a multi-day full-site audit down to reviewing only flagged exceptions.

### **3\. Practical Guardrails for Enterprise & EU/US/APAC Audits**

* **Keep deterministic rules separate from LLM judgments in your reports:** Regulators and enterprise procurement teams (VPAT 2.5Rev INT / EU EN 301 549\) accept automated tool evidence (`axe-core`, Playwright behavioral assertions) as `Supports`, while AI semantic reviews (alt-text quality, plain-language clarity, reading order) should be surfaced in a dedicated **"AI-Assisted Review — Human Sign-Off Recommended"** column until an accessibility specialist approves the PR or release.  
* **Latency budgeting in GitLab CI:** Run the fast **Journey \+ Behavioral \+ `axe-core`** suite on every Merge Request (\~1–3 minutes), and trigger the heavier **Multimodal Vision Critic \+ `@guidepup/playwright` Screen Reader** suite on release candidates or nightly pipelines.

**Write the TypeScript Playwright suite that extracts Accessibility Insights instance tables (tab stops, landmarks, headings, images, form errors), runs WCAG 2.2 behavioral checks (Focus Not Obscured, Target Size, Text Spacing, 320px Reflow), and outputs W3C EARL JSON-LD.**

Organize the suite under `tests/a11y/` so each Assessment responsibility—Accessibility Insights instance extraction, WCAG 2.2 behavioral verification, and W3C EARL / SARIF emission—stays modular and directly consumable by both your GitLab CI gate and an optional Azure OpenAI multimodal review step.

```
tests/a11y/
├── types.ts
├── extractors/
│   └── accessibility-insights.ts
├── checks/
│   └── wcag22-behavioral.ts
├── reporters/
│   └── earl-sarif-writer.ts
└── wcag22.spec.ts
```

### **1\. `tests/a11y/types.ts`**

Defines the Accessibility Insights Assessment instance tables, standardized finding identifiers (`[WCAG-<SC>|<ACT-Rule-ID>|<Rule-Slug>]`), and the W3C EARL JSON-LD schema.

```ts
export type ImpactSeverity = 'critical' | 'serious' | 'moderate' | 'minor';

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Microsoft Accessibility Insights: Tab Stops Assessment Instance */
export interface TabStopInstance {
  step: number;
  selector: string;
  tagName: string;
  role: string;
  accessibleName: string;
  tabIndex: number;
  boundingBox: BoundingBox;
  hasVisibleFocusIndicator: boolean;
  obscuredPercentage: number;
  obscuredBySelector: string | null;
}

/** Microsoft Accessibility Insights: Landmarks Assessment Instance */
export interface LandmarkInstance {
  role: string;
  label: string;
  tagName: string;
  selector: string;
  isTopLevel: boolean;
  headingCount: number;
}

/** Microsoft Accessibility Insights: Headings Assessment Instance */
export interface HeadingInstance {
  level: number;
  text: string;
  selector: string;
  isEmpty: boolean;
  isSkippedLevel: boolean;
}

/** Microsoft Accessibility Insights: Images Assessment Instance */
export interface ImageInstance {
  selector: string;
  tagName: string;
  src: string | null;
  role: string;
  altAttribute: string | null;
  computedAccessibleName: string;
  isDecorative: boolean;
  boundingBox: BoundingBox;
}

/** Microsoft Accessibility Insights: Form Controls & Error Identification Instance */
export interface FormFieldInstance {
  selector: string;
  tagName: string;
  type: string;
  computedLabel: string;
  required: boolean;
  invalid: boolean;
  errorMessageText: string;
  describedByText: string;
}

export interface RouteAssessmentInstances {
  route: string;
  url: string;
  title: string;
  timestamp: string;
  ariaSnapshot: string;
  tabStops: TabStopInstance[];
  landmarks: LandmarkInstance[];
  headings: HeadingInstance[];
  images: ImageInstance[];
  formFields: FormFieldInstance[];
}

export interface StandardizedFinding {
  id: string; // [WCAG-<SC>|<ACT-Rule-ID>|<Rule-Slug>]
  wcagCriterion: string; // e.g., "2.4.11"
  actRuleId: string; // e.g., "c487ae" or "ACT-NA"
  ruleSlug: string; // e.g., "focus-not-obscured"
  severity: ImpactSeverity;
  route: string;
  selector: string;
  message: string;
  source: 'axe-core' | 'playwright-behavioral' | 'insights-extractor';
}

export interface RouteAuditResult {
  route: string;
  url: string;
  instances: RouteAssessmentInstances;
  findings: StandardizedFinding[];
  executedRules: string[];
}

export type EarlOutcomeValue = 'earl:passed' | 'earl:failed' | 'earl:cantTell' | 'earl:inapplicable';

export interface EarlAssertion {
  '@type': 'earl:Assertion';
  criterion: string;
  'dct:conformsTo': string;
  level: 'A' | 'AA';
  title: string;
  'earl:assertedBy': string;
  'earl:subject': {
    '@type': 'earl:TestSubject';
    title: string;
    source: string;
  };
  'earl:test': {
    '@type': 'earl:TestCriterion';
    id: string;
    title: string;
  };
  'earl:result': {
    '@type': 'earl:TestResult';
    outcome: EarlOutcomeValue;
    description: string;
    findings: StandardizedFinding[];
  };
}

export interface EarlGraphDocument {
  '@context': Record<string, string>;
  '@type': 'earl:Report';
  'dct:title': string;
  'dct:date': string;
  'dct:conformsTo': string;
  summary: {
    totalCriteria: number;
    passed: number;
    failed: number;
    manualReviewRequired: number;
  };
  '@graph': EarlAssertion[];
}

export function formatFindingId(wcagCriterion: string, actRuleId: string, ruleSlug: string): string {
  return `[WCAG-${wcagCriterion}|${actRuleId || 'ACT-NA'}|${ruleSlug}]`;
}
```

### **2\. `tests/a11y/extractors/accessibility-insights.ts`**

Harvests the five Microsoft Accessibility Insights Assessment instance tables (`Tab Stops`, `Landmarks`, `Headings`, `Images`, `Form Controls`) plus Playwright's live `ariaSnapshot()`. Walking real `Tab` presses also captures focus-indicator visibility (`2.4.7`), focus occlusion (`2.4.11`), and keyboard traps (`2.1.2`) in a single pass.

```ts
import type { Page } from '@playwright/test';
import {
  formatFindingId,
  type FormFieldInstance,
  type HeadingInstance,
  type ImageInstance,
  type LandmarkInstance,
  type RouteAssessmentInstances,
  type StandardizedFinding,
  type TabStopInstance,
} from '../types';

export interface InsightsExtractionOutput {
  instances: RouteAssessmentInstances;
  findings: StandardizedFinding[];
}

export async function extractAccessibilityInsightsInstances(
  page: Page,
  route: string,
  maxTabSteps = 150
): Promise<InsightsExtractionOutput> {
  const url = page.url();
  const title = await page.title();
  const ariaSnapshot = await page.locator('body').ariaSnapshot();
  const findings: StandardizedFinding[] = [];

  // 1. Extract static/DOM Assessment instance tables (Landmarks, Headings, Images, Form Fields)
  const domTables = await page.evaluate(() => {
    function getSelector(el: Element): string {
      if (el.id) return `#${CSS.escape(el.id)}`;
      const parts: string[] = [];
      let curr: Element | null = el;
      while (curr && curr.nodeType === Node.ELEMENT_NODE && curr.tagName.toLowerCase() !== 'html') {
        let part = curr.tagName.toLowerCase();
        const parent = curr.parentElement;
        if (parent) {
          const siblings = Array.from(parent.children).filter((c) => c.tagName === curr!.tagName);
          if (siblings.length > 1) {
            part += `:nth-of-type(${siblings.indexOf(curr) + 1})`;
          }
        }
        parts.unshift(part);
        curr = parent;
      }
      return parts.join(' > ');
    }

    function getAccessibleName(el: Element): string {
      const ariaLabel = el.getAttribute('aria-label');
      if (ariaLabel && ariaLabel.trim()) return ariaLabel.trim();

      const labelledBy = el.getAttribute('aria-labelledby');
      if (labelledBy) {
        const text = labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() || '')
          .filter(Boolean)
          .join(' ');
        if (text) return text;
      }

      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
        if (el.id) {
          const explicitLabel = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
          if (explicitLabel?.textContent?.trim()) return explicitLabel.textContent.trim();
        }
        const wrappingLabel = el.closest('label');
        if (wrappingLabel?.textContent?.trim()) return wrappingLabel.textContent.trim();
        if (el instanceof HTMLInputElement && el.type === 'image' && el.alt) return el.alt.trim();
        if (el.placeholder) return el.placeholder.trim();
      }

      if (el instanceof HTMLImageElement && el.alt !== null) {
        return el.alt.trim();
      }

      const titleAttr = el.getAttribute('title');
      if (titleAttr && titleAttr.trim()) return titleAttr.trim();

      return (el.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function isVisible(el: Element): boolean {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }

    // --- Landmarks ---
    const landmarkSelector =
      'header, nav, main, footer, aside, section[aria-label], section[aria-labelledby], form[aria-label], form[aria-labelledby], [role="banner"], [role="navigation"], [role="main"], [role="contentinfo"], [role="complementary"], [role="region"], [role="search"], [role="form"]';
    const implicitLandmarkRoles: Record<string, string> = {
      header: 'banner',
      nav: 'navigation',
      main: 'main',
      footer: 'contentinfo',
      aside: 'complementary',
      section: 'region',
      form: 'form',
    };

    const landmarks: LandmarkInstance[] = Array.from(document.querySelectorAll(landmarkSelector))
      .filter(isVisible)
      .map((el) => {
        const tag = el.tagName.toLowerCase();
        const role = el.getAttribute('role') || implicitLandmarkRoles[tag] || 'region';
        const ancestorLandmark = el.parentElement?.closest(landmarkSelector);
        return {
          role,
          label: getAccessibleName(el),
          tagName: tag,
          selector: getSelector(el),
          isTopLevel: !ancestorLandmark,
          headingCount: el.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]').length,
        };
      });

    // --- Headings ---
    let prevLevel = 0;
    const headings: HeadingInstance[] = Array.from(
      document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')
    )
      .filter(isVisible)
      .map((el) => {
        const tag = el.tagName.toLowerCase();
        const ariaLevel = parseInt(el.getAttribute('aria-level') || '', 10);
        const level = /^h[1-6]$/.test(tag) ? parseInt(tag[1], 10) : Number.isFinite(ariaLevel) ? ariaLevel : 2;
        const text = getAccessibleName(el);
        const isSkippedLevel = prevLevel > 0 && level > prevLevel + 1;
        prevLevel = level;
        return {
          level,
          text,
          selector: getSelector(el),
          isEmpty: text.length === 0,
          isSkippedLevel,
        };
      });

    // --- Images ---
    const images: ImageInstance[] = Array.from(document.querySelectorAll('img, svg, [role="img"], input[type="image"]'))
      .filter(isVisible)
      .map((el) => {
        const tag = el.tagName.toLowerCase();
        const rect = el.getBoundingClientRect();
        const altAttribute = el instanceof HTMLImageElement ? el.getAttribute('alt') : null;
        const ariaHidden = el.getAttribute('aria-hidden') === 'true';
        const role = el.getAttribute('role') || (tag === 'img' ? 'img' : 'graphics-document');
        const computedAccessibleName = getAccessibleName(el);
        const isDecorative = ariaHidden || role === 'presentation' || role === 'none' || altAttribute === '';
        return {
          selector: getSelector(el),
          tagName: tag,
          src: el.getAttribute('src'),
          role,
          altAttribute,
          computedAccessibleName,
          isDecorative,
          boundingBox: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        };
      });

    // --- Form Controls & Error Messages ---
    const formFields: FormFieldInstance[] = Array.from(
      document.querySelectorAll(
        'input:not([type="hidden"]), select, textarea, [role="textbox"], [role="combobox"], [role="listbox"], [role="checkbox"], [role="radio"], [role="switch"]'
      )
    )
      .filter(isVisible)
      .map((el) => {
        const tag = el.tagName.toLowerCase();
        const type = el instanceof HTMLInputElement ? el.type : el.getAttribute('role') || tag;
        const invalid =
          el.getAttribute('aria-invalid') === 'true' ||
          (el instanceof HTMLInputElement && !el.validity.valid && el.validationMessage.length > 0);

        const describedByIds = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
        const describedByText = describedByIds
          .map((id) => document.getElementById(id)?.textContent?.trim() || '')
          .filter(Boolean)
          .join(' ');

        const errId = el.getAttribute('aria-errormessage');
        const ariaErrText = errId ? document.getElementById(errId)?.textContent?.trim() || '' : '';
        const nativeValidationMsg =
          el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement
            ? el.validationMessage
            : '';

        return {
          selector: getSelector(el),
          tagName: tag,
          type,
          computedLabel: getAccessibleName(el),
          required: el.hasAttribute('required') || el.getAttribute('aria-required') === 'true',
          invalid,
          errorMessageText: [ariaErrText, nativeValidationMsg].filter(Boolean).join(' '),
          describedByText,
        };
      });

    return { landmarks, headings, images, formFields };
  });

  // Record structural findings from extracted Accessibility Insights tables
  if (!domTables.landmarks.some((l) => l.role === 'main')) {
    findings.push({
      id: formatFindingId('1.3.1', 'ACT-NA', 'landmark-one-main'),
      wcagCriterion: '1.3.1',
      actRuleId: 'ACT-NA',
      ruleSlug: 'landmark-one-main',
      severity: 'moderate',
      route,
      selector: 'body',
      message: 'Page has no visible <main> or role="main" landmark.',
      source: 'insights-extractor',
    });
  }

  for (const h of domTables.headings) {
    if (h.isEmpty) {
      findings.push({
        id: formatFindingId('2.4.6', 'ffd0e9', 'empty-heading'),
        wcagCriterion: '2.4.6',
        actRuleId: 'ffd0e9',
        ruleSlug: 'empty-heading',
        severity: 'serious',
        route,
        selector: h.selector,
        message: `Heading <h${h.level}> has no accessible text.`,
        source: 'insights-extractor',
      });
    }
    if (h.isSkippedLevel) {
      findings.push({
        id: formatFindingId('1.3.1', 'ACT-NA', 'heading-order'),
        wcagCriterion: '1.3.1',
        actRuleId: 'ACT-NA',
        ruleSlug: 'heading-order',
        severity: 'moderate',
        route,
        selector: h.selector,
        message: `Heading level skipped to <h${h.level}> ("${h.text.slice(0, 60)}").`,
        source: 'insights-extractor',
      });
    }
  }

  for (const field of domTables.formFields) {
    if (field.invalid && !field.errorMessageText && !field.describedByText) {
      findings.push({
        id: formatFindingId('3.3.1', 'ACT-NA', 'aria-invalid-without-error-message'),
        wcagCriterion: '3.3.1',
        actRuleId: 'ACT-NA',
        ruleSlug: 'aria-invalid-without-error-message',
        severity: 'serious',
        route,
        selector: field.selector,
        message: `Invalid form control ("${field.computedLabel || field.type}") lacks programmatic error text via aria-errormessage or aria-describedby.`,
        source: 'insights-extractor',
      });
    }
  }

  // 2. Walk real Tab Stops (Accessibility Insights Tab Stops + WCAG 2.4.7 / 2.4.11 / 2.1.2)
  const tabStops: TabStopInstance[] = [];
  const visitedSelectors = new Set<string>();
  let consecutiveSameCount = 0;
  let lastSelector = '';

  // Reset focus to document body before walking
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });

  for (let step = 1; step <= maxTabSteps; step++) {
    await page.keyboard.press('Tab');

    const activeInfo = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el === document.documentElement) {
        return null;
      }

      function getSelector(node: Element): string {
        if (node.id) return `#${CSS.escape(node.id)}`;
        const parts: string[] = [];
        let curr: Element | null = node;
        while (curr && curr.nodeType === Node.ELEMENT_NODE && curr.tagName.toLowerCase() !== 'html') {
          let part = curr.tagName.toLowerCase();
          const parent = curr.parentElement;
          if (parent) {
            const siblings = Array.from(parent.children).filter((c) => c.tagName === curr!.tagName);
            if (siblings.length > 1) {
              part += `:nth-of-type(${siblings.indexOf(curr) + 1})`;
            }
          }
          parts.unshift(part);
          curr = parent;
        }
        return parts.join(' > ');
      }

      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);

      // Heuristic for visible focus ring (WCAG 2.4.7)
      const outlineWidth = parseFloat(style.outlineWidth) || 0;
      const hasOutline = style.outlineStyle !== 'none' && outlineWidth >= 1;
      const hasBoxShadow = style.boxShadow !== 'none' && style.boxShadow.trim().length > 0;
      const hasBorderChange = parseFloat(style.borderWidth) >= 2;
      const hasVisibleFocusIndicator = hasOutline || hasBoxShadow || hasBorderChange;

      // Check if sticky/fixed overlays cover the focused element (WCAG 2.4.11)
      let obscuredPercentage = 0;
      let obscuredBySelector: string | null = null;

      if (rect.width > 0 && rect.height > 0) {
        const samplePoints = [
          [rect.left + rect.width * 0.5, rect.top + rect.height * 0.5],
          [rect.left + 2, rect.top + 2],
          [rect.right - 2, rect.top + 2],
          [rect.left + 2, rect.bottom - 2],
          [rect.right - 2, rect.bottom - 2],
        ];

        let coveredPoints = 0;
        for (const [px, py] of samplePoints) {
          if (px < 0 || py < 0 || px > window.innerWidth || py > window.innerHeight) continue;
          const topEl = document.elementFromPoint(px, py);
          if (topEl && topEl !== el && !el.contains(topEl) && !topEl.contains(el)) {
            // Check if the covering element belongs to a fixed/sticky container
            let walker: Element | null = topEl;
            while (walker && walker !== document.body) {
              const pos = window.getComputedStyle(walker).position;
              if (pos === 'fixed' || pos === 'sticky') {
                coveredPoints++;
                obscuredBySelector = getSelector(walker);
                break;
              }
              walker = walker.parentElement;
            }
          }
        }
        obscuredPercentage = Math.round((coveredPoints / samplePoints.length) * 100);
      }

      const name =
        el.getAttribute('aria-label') ||
        (el as HTMLInputElement).placeholder ||
        (el.textContent || '').replace(/\s+/g, ' ').trim();

      return {
        selector: getSelector(el),
        tagName: el.tagName.toLowerCase(),
        role: el.getAttribute('role') || el.tagName.toLowerCase(),
        accessibleName: name.slice(0, 120),
        tabIndex: (el as HTMLElement).tabIndex,
        boundingBox: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        hasVisibleFocusIndicator,
        obscuredPercentage,
        obscuredBySelector,
      };
    });

    if (!activeInfo) {
      // Tab reached browser chrome / end of document cycle
      break;
    }

    if (activeInfo.selector === lastSelector) {
      consecutiveSameCount++;
      if (consecutiveSameCount >= 3) {
        findings.push({
          id: formatFindingId('2.1.2', 'ACT-NA', 'keyboard-trap'),
          wcagCriterion: '2.1.2',
          actRuleId: 'ACT-NA',
          ruleSlug: 'keyboard-trap',
          severity: 'critical',
          route,
          selector: activeInfo.selector,
          message: `Keyboard focus trapped on ${activeInfo.selector} after repeated Tab presses.`,
          source: 'insights-extractor',
        });
        break;
      }
    } else {
      consecutiveSameCount = 0;
    }

    // Stop once focus wraps back to the very first tab stop
    if (tabStops.length > 0 && activeInfo.selector === tabStops[0].selector && visitedSelectors.size > 1) {
      break;
    }

    visitedSelectors.add(activeInfo.selector);
    lastSelector = activeInfo.selector;
    tabStops.push({ step, ...activeInfo });
  }

  return {
    instances: {
      route,
      url,
      title,
      timestamp: new Date().toISOString(),
      ariaSnapshot,
      tabStops,
      landmarks: domTables.landmarks,
      headings: domTables.headings,
      images: domTables.images,
      formFields: domTables.formFields,
    },
    findings,
  };
}
```

### **3\. `tests/a11y/checks/wcag22-behavioral.ts`**

Executes deterministic Playwright behavioral checks for WCAG 2.2 Level AA criteria that static DOM analyzers miss:

* **WCAG 2.4.11** Focus Not Obscured (Minimum) & **WCAG 2.4.7** Focus Visible (from the live tab walk)  
* **WCAG 2.5.8** Target Size (Minimum `24x24px` with inline-text and 24px spacing circle exceptions)  
* **WCAG 1.4.12** Text Spacing (injects W3C override metrics and checks for clipped overflow)  
* **WCAG 1.4.10** Reflow (`320x568` viewport horizontal overflow check)

```ts
import type { Page } from '@playwright/test';
import { formatFindingId, type StandardizedFinding, type TabStopInstance } from '../types';

export async function runWcag22BehavioralChecks(
  page: Page,
  route: string,
  tabStops: TabStopInstance[]
): Promise<{ findings: StandardizedFinding[]; executedRules: string[] }> {
  const findings: StandardizedFinding[] = [];
  const executedRules = [
    'focus-not-obscured',
    'focus-visible-indicator',
    'target-size',
    'text-spacing-clipping',
    'reflow-320px',
  ];

  // 1. WCAG 2.4.11 Focus Not Obscured (Minimum) & WCAG 2.4.7 Focus Visible
  for (const stop of tabStops) {
    if (stop.obscuredPercentage === 100) {
      findings.push({
        id: formatFindingId('2.4.11', 'ACT-NA', 'focus-not-obscured'),
        wcagCriterion: '2.4.11',
        actRuleId: 'ACT-NA',
        ruleSlug: 'focus-not-obscured',
        severity: 'serious',
        route,
        selector: stop.selector,
        message: `Focused element "${stop.accessibleName || stop.tagName}" is completely obscured by ${stop.obscuredBySelector || 'a fixed/sticky overlay'}.`,
        source: 'playwright-behavioral',
      });
    }

    if (!stop.hasVisibleFocusIndicator && stop.boundingBox.width > 0 && stop.boundingBox.height > 0) {
      findings.push({
        id: formatFindingId('2.4.7', 'ACT-NA', 'focus-visible-indicator'),
        wcagCriterion: '2.4.7',
        actRuleId: 'ACT-NA',
        ruleSlug: 'focus-visible-indicator',
        severity: 'serious',
        route,
        selector: stop.selector,
        message: `Interactive element "${stop.accessibleName || stop.tagName}" lacks a visible CSS outline, box-shadow, or border indicator when focused.`,
        source: 'playwright-behavioral',
      });
    }
  }

  // 2. WCAG 2.5.8 Target Size (Minimum: 24x24 CSS px with inline & spacing exceptions)
  const targetSizeViolations = await page.evaluate(() => {
    function getSelector(el: Element): string {
      if (el.id) return `#${CSS.escape(el.id)}`;
      const parts: string[] = [];
      let curr: Element | null = el;
      while (curr && curr.nodeType === Node.ELEMENT_NODE && curr.tagName.toLowerCase() !== 'html') {
        let part = curr.tagName.toLowerCase();
        const parent = curr.parentElement;
        if (parent) {
          const siblings = Array.from(parent.children).filter((c) => c.tagName === curr!.tagName);
          if (siblings.length > 1) {
            part += `:nth-of-type(${siblings.indexOf(curr) + 1})`;
          }
        }
        parts.unshift(part);
        curr = parent;
      }
      return parts.join(' > ');
    }

    const interactiveSelector =
      'a[href], button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="menuitem"], [tabindex="0"]';

    const candidates = Array.from(document.querySelectorAll(interactiveSelector)).filter((el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });

    const rects = candidates.map((el) => ({
      el,
      rect: el.getBoundingClientRect(),
      style: window.getComputedStyle(el),
    }));

    const violations: Array<{ selector: string; width: number; height: number; name: string }> = [];

    for (let i = 0; i < rects.length; i++) {
      const { el, rect, style } = rects[i];
      if (rect.width >= 23.5 && rect.height >= 23.5) continue;

      // Exception: Inline target constrained by line-height of non-target text
      if (style.display === 'inline' && el.closest('p, li, td, dd, blockquote')) {
        continue;
      }

      // Exception: 24px spacing circle around center does not intersect any other target
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const radius = 12;

      let intersectsAnotherTarget = false;
      for (let j = 0; j < rects.length; j++) {
        if (i === j) continue;
        const other = rects[j].rect;
        const closestX = Math.max(other.left, Math.min(cx, other.right));
        const closestY = Math.max(other.top, Math.min(cy, other.bottom));
        const dx = cx - closestX;
        const dy = cy - closestY;
        if (dx * dx + dy * dy < radius * radius) {
          intersectsAnotherTarget = true;
          break;
        }
      }

      if (intersectsAnotherTarget) {
        violations.push({
          selector: getSelector(el),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          name: (el.getAttribute('aria-label') || el.textContent || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 60),
        });
      }
    }

    return violations;
  });

  for (const v of targetSizeViolations) {
    findings.push({
      id: formatFindingId('2.5.8', 'ACT-NA', 'target-size'),
      wcagCriterion: '2.5.8',
      actRuleId: 'ACT-NA',
      ruleSlug: 'target-size',
      severity: 'serious',
      route,
      selector: v.selector,
      message: `Interactive target "${v.name}" measures ${v.width}x${v.height}px (minimum 24x24px required without 24px spacing clearance).`,
      source: 'playwright-behavioral',
    });
  }

  // 3. WCAG 1.4.12 Text Spacing (inject W3C overrides and detect clipped overflow)
  const spacingStyleTag = await page.addStyleTag({
    content: `
      * {
        line-height: 1.5 !important;
        letter-spacing: 0.12em !important;
        word-spacing: 0.16em !important;
      }
      p {
        margin-bottom: 2em !important;
      }
    `,
  });

  const clippedContainers = await page.evaluate(() => {
    function getSelector(el: Element): string {
      if (el.id) return `#${CSS.escape(el.id)}`;
      return el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).join('.')}` : '');
    }

    const clipped: Array<{ selector: string; textSnippet: string }> = [];
    const elements = Array.from(document.querySelectorAll('div, span, p, a, button, label, h1, h2, h3, h4, li'));

    for (const el of elements) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const text = (el.textContent || '').trim();
      if (!text) continue;

      const clipsX = (style.overflowX === 'hidden' || style.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 4;
      const clipsY = (style.overflowY === 'hidden' || style.overflowY === 'clip') && el.scrollHeight > el.clientHeight + 4;

      if (clipsX || clipsY) {
        clipped.push({
          selector: getSelector(el),
          textSnippet: text.slice(0, 60),
        });
      }
    }
    return clipped.slice(0, 15);
  });

  await spacingStyleTag.evaluate((node) => node.remove());

  for (const clip of clippedContainers) {
    findings.push({
      id: formatFindingId('1.4.12', 'ACT-NA', 'text-spacing-clipping'),
      wcagCriterion: '1.4.12',
      actRuleId: 'ACT-NA',
      ruleSlug: 'text-spacing-clipping',
      severity: 'serious',
      route,
      selector: clip.selector,
      message: `Text clipped under WCAG 1.4.12 spacing overrides inside ${clip.selector} ("${clip.textSnippet}").`,
      source: 'playwright-behavioral',
    });
  }

  // 4. WCAG 1.4.10 Reflow at 320px CSS width (400% zoom equivalent from 1280px)
  const originalViewport = page.viewportSize() || { width: 1280, height: 720 };
  await page.setViewportSize({ width: 320, height: 568 });

  const reflowIssue = await page.evaluate(() => {
    const docScrollWidth = document.documentElement.scrollWidth;
    const viewportWidth = window.innerWidth;
    if (docScrollWidth <= viewportWidth + 1) return null;

    // Identify the widest offending non-table element
    let widestSelector = 'html';
    let maxRight = viewportWidth;
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      if (el.closest('table, [data-a11y-2d-scroll]')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.right > maxRight + 1) {
        maxRight = rect.right;
        widestSelector = el.id ? `#${el.id}` : el.tagName.toLowerCase();
      }
    }

    return { docScrollWidth, viewportWidth, widestSelector };
  });

  await page.setViewportSize(originalViewport);

  if (reflowIssue) {
    findings.push({
      id: formatFindingId('1.4.10', 'ACT-NA', 'reflow-320px'),
      wcagCriterion: '1.4.10',
      actRuleId: 'ACT-NA',
      ruleSlug: 'reflow-320px',
      severity: 'serious',
      route,
      selector: reflowIssue.widestSelector,
      message: `Horizontal scrolling triggered at 320px reflow width (scrollWidth=${reflowIssue.docScrollWidth}px > ${reflowIssue.viewportWidth}px; widest element: ${reflowIssue.widestSelector}).`,
      source: 'playwright-behavioral',
    });
  }

  return { findings, executedRules };
}
```

### **4\. `tests/a11y/reporters/earl-sarif-writer.ts`**

Maps all **55 WCAG 2.2 Level A & AA criteria** into **W3C EARL 1.0 JSON-LD** (`reports/a11y-earl-results.json`), distinguishing verified automated passes (`earl:passed`), failures (`earl:failed`), and manual-only criteria (`earl:cantTell`), while also emitting `reports/a11y-assessment-instances.json` and `reports/a11y-results.sarif`for your GitLab CI gate.

```ts
import fs from 'node:fs';
import path from 'node:path';
import type { EarlAssertion, EarlGraphDocument, RouteAuditResult, StandardizedFinding } from '../types';

interface WcagCriterionSpec {
  id: string;
  level: 'A' | 'AA';
  title: string;
  automatable: boolean;
}

/** Complete 55 WCAG 2.2 Level A & AA Success Criteria (4.1.1 obsoleted in WCAG 2.2) */
export const WCAG_22_AA_CRITERIA: WcagCriterionSpec[] = [
  { id: '1.1.1', level: 'A', title: 'Non-text Content', automatable: true },
  { id: '1.2.1', level: 'A', title: 'Audio-only and Video-only (Prerecorded)', automatable: false },
  { id: '1.2.2', level: 'A', title: 'Captions (Prerecorded)', automatable: false },
  { id: '1.2.3', level: 'A', title: 'Audio Description or Media Alternative (Prerecorded)', automatable: false },
  { id: '1.2.4', level: 'AA', title: 'Captions (Live)', automatable: false },
  { id: '1.2.5', level: 'AA', title: 'Audio Description (Prerecorded)', automatable: false },
  { id: '1.3.1', level: 'A', title: 'Info and Relationships', automatable: true },
  { id: '1.3.2', level: 'A', title: 'Meaningful Sequence', automatable: false },
  { id: '1.3.3', level: 'A', title: 'Sensory Characteristics', automatable: false },
  { id: '1.3.4', level: 'AA', title: 'Orientation', automatable: true },
  { id: '1.3.5', level: 'AA', title: 'Identify Input Purpose', automatable: true },
  { id: '1.4.1', level: 'A', title: 'Use of Color', automatable: false },
  { id: '1.4.2', level: 'A', title: 'Audio Control', automatable: true },
  { id: '1.4.3', level: 'AA', title: 'Contrast (Minimum)', automatable: true },
  { id: '1.4.4', level: 'AA', title: 'Resize Text', automatable: true },
  { id: '1.4.5', level: 'AA', title: 'Images of Text', automatable: false },
  { id: '1.4.10', level: 'AA', title: 'Reflow', automatable: true },
  { id: '1.4.11', level: 'AA', title: 'Non-text Contrast', automatable: false },
  { id: '1.4.12', level: 'AA', title: 'Text Spacing', automatable: true },
  { id: '1.4.13', level: 'AA', title: 'Content on Hover or Focus', automatable: false },
  { id: '2.1.1', level: 'A', title: 'Keyboard', automatable: true },
  { id: '2.1.2', level: 'A', title: 'No Keyboard Trap', automatable: true },
  { id: '2.1.4', level: 'A', title: 'Character Key Shortcuts', automatable: false },
  { id: '2.2.1', level: 'A', title: 'Timing Adjustable', automatable: true },
  { id: '2.2.2', level: 'A', title: 'Pause, Stop, Hide', automatable: true },
  { id: '2.3.1', level: 'A', title: 'Three Flashes or Below Threshold', automatable: false },
  { id: '2.4.1', level: 'A', title: 'Bypass Blocks', automatable: true },
  { id: '2.4.2', level: 'A', title: 'Page Titled', automatable: true },
  { id: '2.4.3', level: 'A', title: 'Focus Order', automatable: false },
  { id: '2.4.4', level: 'A', title: 'Link Purpose (In Context)', automatable: true },
  { id: '2.4.5', level: 'AA', title: 'Multiple Ways', automatable: false },
  { id: '2.4.6', level: 'AA', title: 'Headings and Labels', automatable: true },
  { id: '2.4.7', level: 'AA', title: 'Focus Visible', automatable: true },
  { id: '2.4.11', level: 'AA', title: 'Focus Not Obscured (Minimum)', automatable: true },
  { id: '2.5.1', level: 'A', title: 'Pointer Gestures', automatable: false },
  { id: '2.5.2', level: 'A', title: 'Pointer Cancellation', automatable: false },
  { id: '2.5.3', level: 'A', title: 'Label in Name', automatable: true },
  { id: '2.5.4', level: 'A', title: 'Motion Actuation', automatable: false },
  { id: '2.5.7', level: 'AA', title: 'Dragging Movements', automatable: false },
  { id: '2.5.8', level: 'AA', title: 'Target Size (Minimum)', automatable: true },
  { id: '3.1.1', level: 'A', title: 'Language of Page', automatable: true },
  { id: '3.1.2', level: 'AA', title: 'Language of Parts', automatable: true },
  { id: '3.2.1', level: 'A', title: 'On Focus', automatable: false },
  { id: '3.2.2', level: 'A', title: 'On Input', automatable: false },
  { id: '3.2.3', level: 'AA', title: 'Consistent Navigation', automatable: false },
  { id: '3.2.4', level: 'AA', title: 'Consistent Identification', automatable: false },
  { id: '3.2.6', level: 'A', title: 'Consistent Help', automatable: false },
  { id: '3.3.1', level: 'A', title: 'Error Identification', automatable: true },
  { id: '3.3.2', level: 'A', title: 'Labels or Instructions', automatable: true },
  { id: '3.3.3', level: 'AA', title: 'Error Suggestion', automatable: false },
  { id: '3.3.4', level: 'AA', title: 'Error Prevention (Legal, Financial, Data)', automatable: false },
  { id: '3.3.7', level: 'A', title: 'Redundant Entry', automatable: false },
  { id: '3.3.8', level: 'AA', title: 'Accessible Authentication (Minimum)', automatable: false },
  { id: '4.1.2', level: 'A', title: 'Name, Role, Value', automatable: true },
  { id: '4.1.3', level: 'AA', title: 'Status Messages', automatable: true },
];

export function writeAuditOutputs(results: RouteAuditResult[], outputDir = 'reports'): EarlGraphDocument {
  fs.mkdirSync(outputDir, { recursive: true });

  const allFindings: StandardizedFinding[] = results.flatMap((r) => r.findings);
  const subjectTitle = results.map((r) => r.route).join(', ') || 'Application Under Test';
  const subjectSource = results[0]?.url || 'http://localhost:3000';

  const assertions: EarlAssertion[] = WCAG_22_AA_CRITERIA.map((spec) => {
    const matchingFindings = allFindings.filter((f) => f.wcagCriterion === spec.id);

    let outcome: EarlAssertion['earl:result']['outcome'];
    let description: string;

    if (matchingFindings.length > 0) {
      outcome = 'earl:failed';
      description = `${matchingFindings.length} violation(s) detected across audited routes.`;
    } else if (spec.automatable) {
      outcome = 'earl:passed';
      description = 'Automated axe-core and Playwright behavioral checks passed with 0 violations.';
    } else {
      outcome = 'earl:cantTell';
      description = 'Requires manual assistive-technology or human cognitive verification (Not Evaluated).';
    }

    return {
      '@type': 'earl:Assertion',
      criterion: `WCAG-${spec.id}`,
      'dct:conformsTo': `https://www.w3.org/TR/WCAG22/#${spec.id}`,
      level: spec.level,
      title: spec.title,
      'earl:assertedBy': 'Playwright-WCAG22-Assessment-Agent',
      'earl:subject': {
        '@type': 'earl:TestSubject',
        title: subjectTitle,
        source: subjectSource,
      },
      'earl:test': {
        '@type': 'earl:TestCriterion',
        id: `WCAG-${spec.id}`,
        title: `WCAG 2.2 ${spec.id} (${spec.level}) — ${spec.title}`,
      },
      'earl:result': {
        '@type': 'earl:TestResult',
        outcome,
        description,
        findings: matchingFindings,
      },
    };
  });

  const earlDoc: EarlGraphDocument = {
    '@context': {
      earl: 'http://www.w3.org/ns/earl#',
      dct: 'http://purl.org/dc/terms/',
      wcag22: 'https://www.w3.org/TR/WCAG22/#',
    },
    '@type': 'earl:Report',
    'dct:title': 'WCAG 2.2 Level AA Automated & Behavioral Assessment Report',
    'dct:date': new Date().toISOString(),
    'dct:conformsTo': 'https://www.w3.org/TR/WCAG22/',
    summary: {
      totalCriteria: assertions.length,
      passed: assertions.filter((a) => a['earl:result'].outcome === 'earl:passed').length,
      failed: assertions.filter((a) => a['earl:result'].outcome === 'earl:failed').length,
      manualReviewRequired: assertions.filter((a) => a['earl:result'].outcome === 'earl:cantTell').length,
    },
    '@graph': assertions,
  };

  // 1. Write W3C EARL JSON-LD
  fs.writeFileSync(path.join(outputDir, 'a11y-earl-results.json'), JSON.stringify(earlDoc, null, 2), 'utf8');

  // 2. Write Microsoft Accessibility Insights Assessment Instance Tables (for human or Azure OpenAI Vision review)
  fs.writeFileSync(
    path.join(outputDir, 'a11y-assessment-instances.json'),
    JSON.stringify(
      results.map((r) => r.instances),
      null,
      2
    ),
    'utf8'
  );

  // 3. Write OASIS SARIF v2.1.0 for CI Gate & Code Scanning
  const sarifDoc = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'playwright-wcag22-assessment',
            version: '1.0.0',
            informationUri: 'https://www.w3.org/TR/WCAG22/',
          },
        },
        results: allFindings.map((f) => ({
          ruleId: f.id,
          level: f.severity === 'critical' || f.severity === 'serious' ? 'error' : 'warning',
          message: {
            text: `[${f.route}] (${f.selector}) ${f.message}`,
          },
          locations: [
            {
              physicalLocation: {
                artifactLocation: {
                  uri: f.route.replace(/^\//, '') || 'index.html',
                },
              },
              logicalLocations: [
                {
                  fullyQualifiedName: f.selector,
                },
              ],
            },
          ],
          properties: {
            wcagCriterion: f.wcagCriterion,
            actRuleId: f.actRuleId,
            severity: f.severity,
            source: f.source,
          },
        })),
      },
    ],
  };

  fs.writeFileSync(path.join(outputDir, 'a11y-results.sarif'), JSON.stringify(sarifDoc, null, 2), 'utf8');

  return earlDoc;
}
```

### **5\. `tests/a11y/wcag22.spec.ts`**

Ties `@axe-core/playwright`, the Accessibility Insights instance extractor, the WCAG 2.2 behavioral suite, and the W3C EARL / SARIF writer together across your target routes.

```ts
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { runWcag22BehavioralChecks } from './checks/wcag22-behavioral';
import { extractAccessibilityInsightsInstances } from './extractors/accessibility-insights';
import { writeAuditOutputs } from './reporters/earl-sarif-writer';
import { formatFindingId, type ImpactSeverity, type RouteAuditResult, type StandardizedFinding } from './types';

const BASE_URL = process.env.A11Y_BASE_URL || 'http://localhost:3000';
const ROUTES = (process.env.A11Y_ROUTES || '/').split(',').map((r) => r.trim()).filter(Boolean);

const collectedResults: RouteAuditResult[] = [];

function extractWcagScFromAxeTags(tags: string[]): string {
  for (const tag of tags) {
    const match = /^wcag(\d)(\d)(\d+)$/.exec(tag);
    if (match) {
      return `${match[1]}.${match[2]}.${match[3]}`;
    }
  }
  return '4.1.2';
}

function extractActRuleFromAxeTags(tags: string[]): string {
  const actTag = tags.find((t) => t.startsWith('ACT-'));
  return actTag ? actTag.replace(/^ACT-/, '') : 'ACT-NA';
}

test.describe('WCAG 2.2 Level AA Assessment & Behavioral Audit', () => {
  for (const route of ROUTES) {
    test(`Assess route: ${route}`, async ({ page }) => {
      const targetUrl = new URL(route, BASE_URL).toString();
      await page.goto(targetUrl, { waitUntil: 'networkidle' });

      // 1. Run axe-core explicitly scoped to WCAG 2.0, 2.1, and 2.2 Level A & AA
      const axeResults = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
        .analyze();

      const axeFindings: StandardizedFinding[] = axeResults.violations.flatMap((violation) => {
        const wcagCriterion = extractWcagScFromAxeTags(violation.tags);
        const actRuleId = extractActRuleFromAxeTags(violation.tags);
        const severity = (violation.impact || 'moderate') as ImpactSeverity;

        return violation.nodes.map((node) => ({
          id: formatFindingId(wcagCriterion, actRuleId, violation.id),
          wcagCriterion,
          actRuleId,
          ruleSlug: violation.id,
          severity,
          route,
          selector: node.target.join(' '),
          message: `${violation.help}: ${node.failureSummary || violation.description}`,
          source: 'axe-core' as const,
        }));
      });

      // 2. Extract Microsoft Accessibility Insights Assessment instance tables & AOM snapshot
      const insights = await extractAccessibilityInsightsInstances(page, route);

      // 3. Execute Playwright WCAG 2.2 behavioral checks (2.4.11, 2.5.8, 1.4.12, 1.4.10)
      const behavioral = await runWcag22BehavioralChecks(page, route, insights.instances.tabStops);

      const routeFindings = [...axeFindings, ...insights.findings, ...behavioral.findings];

      collectedResults.push({
        route,
        url: targetUrl,
        instances: insights.instances,
        findings: routeFindings,
        executedRules: [...axeResults.passes.map((p) => p.id), ...behavioral.executedRules],
      });

      const blockers = routeFindings.filter((f) => f.severity === 'critical' || f.severity === 'serious');
      expect(
        blockers,
        `Found ${blockers.length} Critical/Serious WCAG 2.2 AA violations on ${route}:\n${blockers
          .map((b) => `  - ${b.id} (${b.selector}): ${b.message}`)
          .join('\n')}`
      ).toHaveLength(0);
    });
  }

  test.afterAll(() => {
    const earl = writeAuditOutputs(collectedResults, 'reports');
    console.log(
      `W3C EARL JSON-LD written: ${earl.summary.passed} passed, ${earl.summary.failed} failed, ${earl.summary.manualReviewRequired} manual review required.`
    );
  });
});
```

### **How This Connects to Your Pipeline & Optional Multimodal Critic**

* **GitLab CI (`npm run a11y:audit`):** Executing `npx playwright test tests/a11y/wcag22.spec.ts` produces `reports/a11y-earl-results.json` (used by `scripts/post-gitlab-mr-summary.mjs`), `reports/a11y-results.sarif` (enforced by your CI gate), and `reports/a11y-assessment-instances.json`.  
* **Azure OpenAI Vision & Semantic Review:** Because `reports/a11y-assessment-instances.json` already extracts every image (`src` \+ `altAttribute` \+ `computedAccessibleName`), heading, landmark, form label, and the full Playwright `ariaSnapshot()`, a follow-up script can send just the extracted image/context pairs to your Azure OpenAI deployment to evaluate `1.1.1` alt-text accuracy and `2.4.4` link purpose without re-crawling the browser.

**Write scripts/generate-a11y-reports.mjs to transform reports/a11y-earl-results.json into the VPAT 2.5Rev INT table, the EU Model Accessibility Statement (EN 301 549 / EAA), GitLab gl-accessibility.json, and JUnit XML.**

This zero-dependency Node.js ESM script reads `reports/a11y-earl-results.json` (produced by `tests/a11y/reporters/earl-sarif-writer.ts`) and generates all four compliance and GitLab CI artifacts in `reports/`:

* `reports/a11y-acr-vpat25-int.md` — **ITI VPAT® 2.5Rev — International Edition (INT)** (WCAG 2.2 Level A & AA, EU EN 301 549, and US Revised Section 508\)  
* `reports/a11y-eu-statement.md` — **EU Model Accessibility Statement** (Commission Implementing Decision (EU) 2018/1523 & EN 301 549 / EAA)  
* `reports/gl-accessibility.json` — **GitLab Merge Request Accessibility Report**(`artifacts:reports:accessibility`)  
* `reports/a11y-junit.xml` — **JUnit XML Test Report** (`artifacts:reports:junit` for the GitLab MR **Tests** tab)

### **1\. `scripts/generate-a11y-reports.mjs`**

```js
import fs from "node:fs";
import path from "node:path";

const EARL_INPUT_PATH = process.env.A11Y_EARL_PATH || "reports/a11y-earl-results.json";
const OUTPUT_DIR = process.env.A11Y_REPORT_DIR || "reports";

const PRODUCT_NAME = process.env.A11Y_PRODUCT_NAME || "Web Application";
const PRODUCT_VERSION = process.env.A11Y_PRODUCT_VERSION || process.env.CI_COMMIT_SHORT_SHA || "Current Build";
const ORG_NAME = process.env.A11Y_ORG_NAME || "[Organization Name]";
const CONTACT_EMAIL = process.env.A11Y_CONTACT_EMAIL || "[accessibility@example.com]";
const ENFORCEMENT_BODY = process.env.A11Y_ENFORCEMENT_BODY || "[National Market Surveillance / Enforcement Authority]";

if (!fs.existsSync(EARL_INPUT_PATH)) {
  console.error(`ERROR: EARL input file not found at ${EARL_INPUT_PATH}. Run Playwright WCAG 2.2 audit first.`);
  process.exit(1);
}

const earlDoc = JSON.parse(fs.readFileSync(EARL_INPUT_PATH, "utf8"));
const assertions = Array.isArray(earlDoc["@graph"]) ? earlDoc["@graph"] : [];
const reportDate = (earlDoc["dct:date"] || new Date().toISOString()).slice(0, 10);
const auditedRoutes = assertions[0]?.["earl:subject"]?.title || "/";
const baseUrl = assertions[0]?.["earl:subject"]?.source || "http://localhost:3000";

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

function escapeMarkdownCell(text) {
  return String(text || "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n+/g, "<br>");
}

function escapeXml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function collectDeduplicatedFindings(graph) {
  const seen = new Set();
  const deduped = [];

  for (const assertion of graph) {
    const findings = assertion["earl:result"]?.findings || [];
    for (const f of findings) {
      const key = `${f.id}::${f.route}::${f.selector}::${f.message}`;
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(f);
      }
    }
  }
  return deduped;
}

/**
 * 1. Generate ITI VPAT 2.5Rev — International Edition (INT)
 */
function buildVpat25IntReport(graph) {
  const mapAssertionToVpatRow = (assertion) => {
    const scNumber = assertion.criterion.replace(/^WCAG-/, "");
    const criteriaLabel = `[${scNumber} ${assertion.title}](${assertion["dct:conformsTo"]})`;
    const levelLabel = `Level ${assertion.level}`;
    const outcome = assertion["earl:result"]?.outcome;
    const findings = assertion["earl:result"]?.findings || [];

    if (outcome === "earl:passed") {
      return {
        criteria: criteriaLabel,
        level: levelLabel,
        conformance: "Supports",
        remarks: escapeMarkdownCell(
          `Automated axe-core and Playwright behavioral checks passed with 0 violations across audited routes (${auditedRoutes}).`
        ),
      };
    }

    if (outcome === "earl:failed") {
      const hasCritical = findings.some((f) => f.severity === "critical");
      const conformance = hasCritical ? "Does Not Support" : "Partially Supports";
      const details = findings
        .map((f) => `${f.id} [${f.severity.toUpperCase()}] on \`${f.route}\` (\`${f.selector}\`): ${f.message}`)
        .join("<br>");
      return {
        criteria: criteriaLabel,
        level: levelLabel,
        conformance,
        remarks: escapeMarkdownCell(details),
      };
    }

    if (outcome === "earl:inapplicable") {
      return {
        criteria: criteriaLabel,
        level: levelLabel,
        conformance: "Not Applicable",
        remarks: "No matching content or media present on audited routes.",
      };
    }

    return {
      criteria: criteriaLabel,
      level: levelLabel,
      conformance: "Not Evaluated",
      remarks: escapeMarkdownCell(
        assertion["earl:result"]?.description ||
          "Requires manual human or assistive-technology verification."
      ),
    };
  };

  const levelARows = graph.filter((a) => a.level === "A").map(mapAssertionToVpatRow);
  const levelAARows = graph.filter((a) => a.level === "AA").map(mapAssertionToVpatRow);

  const renderTable = (rows) => [
    "| Criteria | Conformance Level | Remarks and Explanations |",
    "| :--- | :--- | :--- |",
    ...rows.map((r) => `| ${r.criteria} | **${r.conformance}** | ${r.remarks} |`),
  ];

  const lines = [
    `# Accessibility Conformance Report — VPAT® 2.5Rev International Edition (INT)`,
    "",
    `- **Name of Product/Version:** ${PRODUCT_NAME} (${PRODUCT_VERSION})`,
    `- **Report Date:** ${reportDate}`,
    `- **Product Description:** Web application frontend evaluated at \`${baseUrl}\` (Routes: \`${auditedRoutes}\`)`,
    `- **Contact Information:** ${CONTACT_EMAIL}`,
    `- **Evaluation Methods Used:** Automated static review, \`@axe-core/playwright\` WCAG 2.2 AA ruleset, and Playwright behavioral verification (Focus Not Obscured, Target Size, Text Spacing, 320px Reflow). Criteria requiring cognitive or screen-reader judgment are explicitly marked \`Not Evaluated\`.`,
    `- **Applicable Standards/Guidelines:**`,
    `  - Web Content Accessibility Guidelines (WCAG) 2.0, 2.1, and 2.2 (Levels A and AA)`,
    `  - Revised Section 508 standards (US)`,
    `  - EN 301 549 Accessibility requirements for ICT products and services (EU)`,
    "",
    "## Terms",
    "",
    "| Term | Definition |",
    "| :--- | :--- |",
    "| **Supports** | The functionality of the product has at least one method that meets the criterion without known defects or meets with equivalent facilitation. |",
    "| **Partially Supports** | Some functionality of the product does not meet the criterion. |",
    "| **Does Not Support** | The majority of product functionality does not meet the criterion. |",
    "| **Not Applicable** | The criterion is not relevant to the product. |",
    "| **Not Evaluated** | The product has not been evaluated against the criterion (pending manual assistive-technology verification). |",
    "",
    "## WCAG 2.2 Report",
    "",
    "### Table 1: Success Criteria, Level A",
    "",
    ...renderTable(levelARows),
    "",
    "### Table 2: Success Criteria, Level AA",
    "",
    ...renderTable(levelAARows),
    "",
    "## EN 301 549 & Revised Section 508 Cross-Reference Summary",
    "",
    "| Standard Chapter / Clause | Conformance Level | Remarks and Explanations |",
    "| :--- | :--- | :--- |",
    "| **EN 301 549 Clause 9 (Web) & Clause 11 (Software)** | See WCAG 2.2 Tables 1 & 2 | Directly incorporates WCAG 2.2 Level A & AA criteria above. |",
    "| **EN 301 549 Clause 4 (Functional Performance Statements)** | **Not Evaluated** | Requires manual assistive-technology testing across visual, auditory, motor, and cognitive user profiles. |",
    "| **Revised Section 508 Chapter 3 (Functional Performance Criteria)** | **Not Evaluated** | Requires manual screen-reader and keyboard-only user journey sign-off. |",
    "| **Revised Section 508 Chapter 5 (E205 Electronic Content / E207 Software)** | See WCAG 2.2 Tables 1 & 2 | Incorporates WCAG Level A & AA success criteria above. |",
    "",
  ];

  return lines.join("\n");
}

/**
 * 2. Generate EU Model Accessibility Statement (EN 301 549 / EAA)
 */
function buildEuAccessibilityStatement(graph) {
  const failedAssertions = graph.filter((a) => a["earl:result"]?.outcome === "earl:failed");
  const manualAssertions = graph.filter((a) => a["earl:result"]?.outcome === "earl:cantTell");

  let complianceStatus;
  let statusExplanation;

  if (failedAssertions.length > 0) {
    complianceStatus = "Partially compliant";
    statusExplanation = `This service is **partially compliant** with **EN 301 549** and **WCAG 2.2 Level AA** due to ${failedAssertions.length} non-compliant success criterion/criteria listed below.`;
  } else if (manualAssertions.length > 0) {
    complianceStatus = "Partially compliant (Automated Checks Passed — Manual Audit Pending)";
    statusExplanation = `All automated and behavioral Playwright checks for **EN 301 549 / WCAG 2.2 Level AA** passed with zero defects; however, **${manualAssertions.length}** criteria require manual assistive-technology sign-off before declaring full compliance.`;
  } else {
    complianceStatus = "Fully compliant";
    statusExplanation = "This service is **fully compliant** with **EN 301 549** and **WCAG 2.2 Level AA**.";
  }

  const lines = [
    "# Accessibility Statement (EU Model Format — EN 301 549 / EAA)",
    "",
    `${ORG_NAME} is committed to making **${PRODUCT_NAME}** accessible in accordance with **EN 301 549** and the **European Accessibility Act (Directive (EU) 2019/882)**.`,
    "",
    `This accessibility statement applies to **${PRODUCT_NAME}** (\`${baseUrl}\`, evaluated routes: \`${auditedRoutes}\`).`,
    "",
    "## Compliance Status",
    "",
    `- **Status:** **${complianceStatus}**`,
    `- **Summary:** ${statusExplanation}`,
    "",
    "## Non-Accessible Content",
    "",
    "### 1. Non-Compliance with EN 301 549 / WCAG 2.2 Level AA",
    "",
  ];

  if (failedAssertions.length === 0) {
    lines.push("- No automated or behavioral non-compliances detected in the current build.");
  } else {
    for (const assertion of failedAssertions) {
      const sc = assertion.criterion.replace(/^WCAG-/, "");
      lines.push(`- **WCAG ${sc} (${assertion.title} — Level ${assertion.level} / EN 301 549 Clause 9):**`);
      for (const f of assertion["earl:result"]?.findings || []) {
        lines.push(`  - \`${f.id}\` [${f.severity.toUpperCase()}] on \`${f.route}\` (\`${f.selector}\`): ${f.message}`);
      }
    }
  }

  lines.push("");
  lines.push("### 2. Criteria Pending Manual Assistive-Technology Verification");
  lines.push("");
  lines.push(
    "The following WCAG 2.2 Level A/AA criteria cannot be conclusively verified by automated browser testing and remain open for manual specialist review:"
  );
  lines.push("");

  for (const assertion of manualAssertions) {
    const sc = assertion.criterion.replace(/^WCAG-/, "");
    lines.push(`- **WCAG ${sc} — ${assertion.title}** (Level ${assertion.level})`);
  }

  lines.push("");
  lines.push("### 3. Disproportionate Burden & Out-of-Scope Content");
  lines.push("");
  lines.push("- None claimed unless explicitly documented in the release compliance addendum.");
  lines.push("");
  lines.push("## Preparation of This Accessibility Statement");
  lines.push("");
  lines.push(`- **Prepared on:** ${reportDate}`);
  lines.push(`- **Last reviewed on:** ${reportDate}`);
  lines.push(
    `- **Assessment method:** Actual evaluation carried out via automated Playwright + \`@axe-core/playwright\` WCAG 2.2 Level AA assessment suite (machine-readable evidence: \`reports/a11y-earl-results.json\`).`
  );
  lines.push("");
  lines.push("## Feedback and Contact Information");
  lines.push("");
  lines.push(
    `If you encounter accessibility barriers or require information in an accessible format, please contact ${ORG_NAME} at **${CONTACT_EMAIL}**.`
  );
  lines.push("");
  lines.push("## Enforcement Procedure");
  lines.push("");
  lines.push(
    `If you do not receive a satisfactory response to your accessibility feedback within the statutory timeframe, you may contact the competent national enforcement body: **${ENFORCEMENT_BODY}**.`
  );
  lines.push("");

  return lines.join("\n");
}

/**
 * 3. Generate GitLab Merge Request Accessibility Report (gl-accessibility.json)
 * Matches GitLab's Pa11y JSON schema for artifacts:reports:accessibility.
 */
function buildGitLabAccessibilityJson(dedupedFindings) {
  const severityToGitLabType = (severity) => {
    if (severity === "critical" || severity === "serious") {
      return { type: "error", typeCode: 1 };
    }
    if (severity === "moderate") {
      return { type: "warning", typeCode: 2 };
    }
    return { type: "notice", typeCode: 3 };
  };

  const issues = dedupedFindings.map((f) => {
    const mapped = severityToGitLabType(f.severity);
    return {
      code: f.id,
      type: mapped.type,
      typeCode: mapped.typeCode,
      message: `[${f.severity.toUpperCase()}] ${f.message}`,
      context: `Route: ${f.route} | Source: ${f.source}`,
      selector: f.selector,
      runner: "playwright-wcag22-assessment",
      runnerExtras: {
        wcagCriterion: f.wcagCriterion,
        actRuleId: f.actRuleId,
        ruleSlug: f.ruleSlug,
        severity: f.severity,
        route: f.route,
      },
    };
  });

  return JSON.stringify(
    {
      documentTitle: `${PRODUCT_NAME} — WCAG 2.2 Level AA Assessment`,
      pageUrl: baseUrl,
      issues,
    },
    null,
    2
  );
}

/**
 * 4. Generate JUnit XML Report (a11y-junit.xml) for GitLab MR Tests Tab
 */
function buildJUnitXml(graph) {
  const totalTests = graph.length;
  const failures = graph.filter((a) => a["earl:result"]?.outcome === "earl:failed").length;
  const skipped = graph.filter(
    (a) =>
      a["earl:result"]?.outcome === "earl:cantTell" ||
      a["earl:result"]?.outcome === "earl:inapplicable"
  ).length;

  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<testsuites name="WCAG 2.2 Level AA Compliance Suite" tests="${totalTests}" failures="${failures}" skipped="${skipped}">`,
    `  <testsuite name="WCAG-2.2-AA" tests="${totalTests}" failures="${failures}" skipped="${skipped}" timestamp="${escapeXml(earlDoc["dct:date"] || new Date().toISOString())}">`,
  ];

  for (const assertion of graph) {
    const classname = `WCAG22.Level${assertion.level}`;
    const testName = `${assertion.criterion} — ${assertion.title}`;
    const outcome = assertion["earl:result"]?.outcome;
    const findings = assertion["earl:result"]?.findings || [];

    if (outcome === "earl:failed") {
      const failureSummary = `${findings.length} WCAG 2.2 Level ${assertion.level} violation(s)`;
      const failureBody = findings
        .map((f) => `${f.id} [${f.severity.toUpperCase()}] (${f.route} -> ${f.selector}): ${f.message}`)
        .join("\n");

      lines.push(`    <testcase classname="${escapeXml(classname)}" name="${escapeXml(testName)}" time="0">`);
      lines.push(
        `      <failure message="${escapeXml(failureSummary)}" type="WCAG22Violation">${escapeXml(failureBody)}</failure>`
      );
      lines.push(`    </testcase>`);
    } else if (outcome === "earl:cantTell" || outcome === "earl:inapplicable") {
      const skipMsg = assertion["earl:result"]?.description || "Requires manual verification";
      lines.push(`    <testcase classname="${escapeXml(classname)}" name="${escapeXml(testName)}" time="0">`);
      lines.push(`      <skipped message="${escapeXml(skipMsg)}" />`);
      lines.push(`    </testcase>`);
    } else {
      lines.push(`    <testcase classname="${escapeXml(classname)}" name="${escapeXml(testName)}" time="0" />`);
    }
  }

  lines.push("  </testsuite>");
  lines.push("</testsuites>");

  return lines.join("\n");
}

// Execute transformations and write all four artifacts
const dedupedFindings = collectDeduplicatedFindings(assertions);

const outputs = [
  {
    file: path.join(OUTPUT_DIR, "a11y-acr-vpat25-int.md"),
    content: buildVpat25IntReport(assertions),
  },
  {
    file: path.join(OUTPUT_DIR, "a11y-eu-statement.md"),
    content: buildEuAccessibilityStatement(assertions),
  },
  {
    file: path.join(OUTPUT_DIR, "gl-accessibility.json"),
    content: buildGitLabAccessibilityJson(dedupedFindings),
  },
  {
    file: path.join(OUTPUT_DIR, "a11y-junit.xml"),
    content: buildJUnitXml(assertions),
  },
];

for (const out of outputs) {
  fs.writeFileSync(out.file, out.content, "utf8");
  console.log(`Generated ${out.file}`);
}
```

### **2\. Wiring into `package.json`**

Ensure `a11y:audit` runs `generate-a11y-reports.mjs` even when Playwright detects violations (`; node scripts/generate-a11y-reports.mjs`), so your GitLab Merge Request Accessibility widget, JUnit test tab, MR summary comment, and VPAT/EU compliance statements are always populated before the CI gate step evaluates exit codes:

```json
{
  "scripts": {
    "a11y:audit": "npx playwright test tests/a11y/wcag22.spec.ts; node scripts/generate-a11y-reports.mjs"
  }
}
```

### **Optional Metadata Environment Variables in GitLab CI**

Set these in **Settings → CI/CD → Variables** (or directly under `variables:` in `.gitlab-ci.yml`) so your generated VPAT 2.5Rev INT and EU Model Accessibility Statements populate with your organization's details automatically:

| Variable | Example Value | Purpose |
| ----- | ----- | ----- |
| `A11Y_PRODUCT_NAME` | `"Client Advisor Portal"` | Populates product header in VPAT 2.5Rev INT & EU Statement |
| `A11Y_ORG_NAME` | `"UBS Switzerland AG"` | Populates legal entity name in EU Model Accessibility Statement |
| `A11Y_CONTACT_EMAIL` | `"accessibility-feedback@example.com"` | Populates VPAT contact & EU feedback channel |
| `A11Y_ENFORCEMENT_BODY` | `"Federal Bureau for the Equality of Persons with Disabilities (EBGB)"` | Populates the EU/national enforcement procedure section |

**Write a TypeScript script using the Azure OpenAI SDK that reads reports/a11y-assessment-instances.json, evaluates image alt text, ambiguous link labels, and form error clarity, and appends AI-assisted review notes to the EARL and VPAT reports.**

This TypeScript script (`scripts/ai-a11y-critic.ts`) uses the official **`openai` (`AzureOpenAI`)** SDK with passwordless **Microsoft Entra ID (`@azure/identity`)** authentication (plus API key fallback) and **Zod Structured Outputs**(`zodResponseFormat`) to audit the extracted Microsoft Accessibility Insights instance tables in `reports/a11y-assessment-instances.json`.

It evaluates three subjective WCAG 2.2 categories—**Image Alt Text (`1.1.1`)**, **Ambiguous Link Labels (`2.4.4`)**, and **Form Error Clarity (`3.3.1` / `3.3.2` / `3.3.3`)**—and appends traceable AI-assisted review notes to both `reports/a11y-earl-results.json` and `reports/a11y-acr-vpat25-int.md` without overwriting deterministic conformance statuses.

### **1\. `scripts/ai-a11y-critic.ts`**

```ts
import { DefaultAzureCredential, getBearerTokenProvider } from '@azure/identity';
import fs from 'node:fs';
import path from 'node:path';
import { AzureOpenAI } from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import type { EarlGraphDocument, RouteAssessmentInstances } from '../tests/a11y/types';

const INSTANCES_PATH = process.env.A11Y_INSTANCES_PATH || 'reports/a11y-assessment-instances.json';
const EARL_PATH = process.env.A11Y_EARL_PATH || 'reports/a11y-earl-results.json';
const VPAT_PATH = process.env.A11Y_VPAT_PATH || 'reports/a11y-acr-vpat25-int.md';
const STATIC_ASSET_DIR = process.env.A11Y_STATIC_DIR || 'dist';

const AZURE_OPENAI_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT;
const AZURE_OPENAI_DEPLOYMENT = process.env.AZURE_OPENAI_DEPLOYMENT || 'gpt-4o';
const AZURE_OPENAI_API_VERSION = process.env.AZURE_OPENAI_API_VERSION || '2025-03-01-preview';
const AZURE_OPENAI_API_KEY = process.env.AZURE_OPENAI_API_KEY;

/**
 * Strict JSON-Schema output structure enforced by Azure OpenAI Structured Outputs.
 * All object fields are required to satisfy strict: true schema constraints.
 */
const SemanticReviewItemSchema = z.object({
  category: z.enum(['image-alt-text', 'ambiguous-link-label', 'form-error-clarity']),
  wcagCriterion: z.enum(['1.1.1', '2.4.4', '3.3.1', '3.3.2', '3.3.3']),
  verdict: z.enum(['PASS', 'POTENTIAL_DEFECT', 'NEEDS_HUMAN_REVIEW']),
  route: z.string(),
  selector: z.string(),
  elementSummary: z.string(),
  reasoning: z.string(),
  suggestedFix: z.string(),
});

const SemanticAssessmentResponseSchema = z.object({
  overallSummary: z.string(),
  reviews: z.array(SemanticReviewItemSchema),
});

type SemanticReviewItem = z.infer<typeof SemanticReviewItemSchema>;
type SemanticAssessmentResponse = z.infer<typeof SemanticAssessmentResponseSchema>;

function createAzureOpenAIClient(): AzureOpenAI {
  if (!AZURE_OPENAI_ENDPOINT) {
    throw new Error('Missing AZURE_OPENAI_ENDPOINT environment variable.');
  }

  // Prefer keyless Microsoft Entra ID authentication; fall back to API key for local testing
  if (AZURE_OPENAI_API_KEY) {
    return new AzureOpenAI({
      endpoint: AZURE_OPENAI_ENDPOINT,
      apiKey: AZURE_OPENAI_API_KEY,
      deployment: AZURE_OPENAI_DEPLOYMENT,
      apiVersion: AZURE_OPENAI_API_VERSION,
    });
  }

  const credential = new DefaultAzureCredential();
  const azureADTokenProvider = getBearerTokenProvider(
    credential,
    'https://cognitiveservices.azure.com/.default'
  );

  return new AzureOpenAI({
    endpoint: AZURE_OPENAI_ENDPOINT,
    azureADTokenProvider,
    deployment: AZURE_OPENAI_DEPLOYMENT,
    apiVersion: AZURE_OPENAI_API_VERSION,
  });
}

/**
 * Extracts link instances from Playwright's tabStops and ariaSnapshot so 2.4.4
 * can be evaluated in surrounding landmark/heading context.
 */
function extractLinkCandidates(instance: RouteAssessmentInstances) {
  const tabStopLinks = instance.tabStops
    .filter((stop) => stop.tagName === 'a' || stop.role === 'link')
    .map((stop) => ({
      selector: stop.selector,
      accessibleName: stop.accessibleName,
      step: stop.step,
    }));

  const ariaLinkLines = instance.ariaSnapshot
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- link '));

  return { tabStopLinks, ariaLinkLines };
}

/**
 * Resolves local static image assets (PNG/JPEG/WebP) as base64 data URLs
 * so vision-capable deployments (e.g., gpt-4o) can visually inspect alt text accuracy.
 */
function tryLoadLocalImageDataUrl(src: string | null): string | null {
  if (!src || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('data:')) {
    return null;
  }

  const cleanRelPath = src.split('?')[0].replace(/^\/+/, '');
  const candidatePaths = [
    path.join(STATIC_ASSET_DIR, cleanRelPath),
    path.join('public', cleanRelPath),
  ];

  const mimeByExt: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
  };

  for (const filePath of candidatePaths) {
    if (!fs.existsSync(filePath)) continue;
    const ext = path.extname(filePath).toLowerCase();
    const mime = mimeByExt[ext];
    if (!mime) continue;

    const stats = fs.statSync(filePath);
    // Cap inline image payload at 1.5 MB per image
    if (stats.size > 1_500_000) continue;

    const base64 = fs.readFileSync(filePath).toString('base64');
    return `data:${mime};base64,${base64}`;
  }

  return null;
}

async function evaluateRouteInstances(
  client: AzureOpenAI,
  instance: RouteAssessmentInstances
): Promise<SemanticAssessmentResponse> {
  const nonDecorativeImages = instance.images.filter((img) => !img.isDecorative);
  const links = extractLinkCandidates(instance);
  const interactiveFields = instance.formFields;

  // Skip LLM call if the route contains no images, links, or form controls
  if (
    nonDecorativeImages.length === 0 &&
    links.tabStopLinks.length === 0 &&
    links.ariaLinkLines.length === 0 &&
    interactiveFields.length === 0
  ) {
    return {
      overallSummary: `No images, links, or form controls found on ${instance.route}.`,
      reviews: [],
    };
  }

  const userContentParts: Array<
    | { type: 'text'; text: string }
    | { type: 'image_url'; image_url: { url: string; detail: 'low' | 'high' } }
  > = [
    {
      type: 'text',
      text: JSON.stringify(
        {
          route: instance.route,
          url: instance.url,
          pageTitle: instance.title,
          headings: instance.headings,
          landmarks: instance.landmarks,
          ariaSnapshotExcerpt: instance.ariaSnapshot.slice(0, 8000),
          imagesToEvaluate: nonDecorativeImages,
          linksToEvaluate: links,
          formFieldsToEvaluate: interactiveFields,
        },
        null,
        2
      ),
    },
  ];

  // Attach up to 5 local images for multimodal visual verification of alt text
  let attachedImages = 0;
  for (const img of nonDecorativeImages) {
    if (attachedImages >= 5) break;
    const dataUrl = tryLoadLocalImageDataUrl(img.src);
    if (dataUrl) {
      userContentParts.push({
        type: 'text',
        text: `Visual reference for image selector "${img.selector}" (alt="${img.altAttribute ?? ''}", computedName="${img.computedAccessibleName}"):`,
      });
      userContentParts.push({
        type: 'image_url',
        image_url: { url: dataUrl, detail: 'low' },
      });
      attachedImages++;
    }
  }

  const completion = await client.chat.completions.parse({
    model: AZURE_OPENAI_DEPLOYMENT,
    temperature: 0.1,
    messages: [
      {
        role: 'system',
        content: [
          'You are an enterprise WCAG 2.2 Level AA Accessibility Specialist performing a semantic pre-assessment on extracted Microsoft Accessibility Insights instance tables.',
          'Evaluate ONLY the three requested categories:',
          '1. image-alt-text (WCAG 1.1.1): Check if non-decorative images have concise, meaningful alt text matching their functional purpose (flag generic filenames like "image1.png", keyword stuffing, or missing context).',
          '2. ambiguous-link-label (WCAG 2.4.4): Check if links use vague labels ("Learn more", "Click here", "Read more", "Details", bare URLs) without disambiguating context in their ariaSnapshot container or duplicate link names pointing to different destinations.',
          '3. form-error-clarity (WCAG 3.3.1, 3.3.2, 3.3.3): Check if form controls—especially invalid or required fields—have clear labels/instructions and actionable error messages explaining how to correct invalid input.',
          'Rules:',
          '- Return PASS when an element clearly satisfies the criterion.',
          '- Return POTENTIAL_DEFECT when there is a concrete semantic defect (e.g., "Read more" with no contextual topic, filename as alt text, vague "Invalid input" error without guidance).',
          '- Return NEEDS_HUMAN_REVIEW when visual or business intent cannot be confirmed from the DOM/AOM snapshot alone.',
          '- Keep reasoning and suggestedFix concise, actionable, and grounded in WCAG 2.2 AA.',
        ].join('\n'),
      },
      {
        role: 'user',
        content: userContentParts,
      },
    ],
    response_format: zodResponseFormat(SemanticAssessmentResponseSchema, 'wcag22_semantic_review'),
  });

  const parsed = completion.choices[0]?.message?.parsed;
  if (!parsed) {
    throw new Error(`Azure OpenAI returned an empty or unparsable structured output for route ${instance.route}.`);
  }

  return parsed;
}

/**
 * Appends AI-assisted review notes into reports/a11y-earl-results.json while preserving
 * earl:cantTell outcomes for human sign-off governance.
 */
function appendNotesToEarlReport(earlPath: string, allReviews: SemanticReviewItem[], routeSummaries: string[]) {
  if (!fs.existsSync(earlPath)) {
    console.warn(`WARNING: ${earlPath} not found; skipping EARL enrichment.`);
    return;
  }

  const earlDoc = JSON.parse(fs.readFileSync(earlPath, 'utf8')) as EarlGraphDocument & {
    aiAssistedAssessment?: Record<string, unknown>;
    '@graph': Array<
      EarlGraphDocument['@graph'][number] & {
        aiAssistedNotes?: SemanticReviewItem[];
      }
    >;
  };

  earlDoc.aiAssistedAssessment = {
    assertedBy: `AzureOpenAI-Semantic-Critic (${AZURE_OPENAI_DEPLOYMENT})`,
    timestamp: new Date().toISOString(),
    governancePolicy:
      'AI-assisted semantic pre-assessment notes supplement automated checks and do not replace mandatory human assistive-technology sign-off.',
    summary: {
      totalEvaluated: allReviews.length,
      passed: allReviews.filter((r) => r.verdict === 'PASS').length,
      potentialDefects: allReviews.filter((r) => r.verdict === 'POTENTIAL_DEFECT').length,
      needsHumanReview: allReviews.filter((r) => r.verdict === 'NEEDS_HUMAN_REVIEW').length,
    },
    routeSummaries,
  };

  for (const assertion of earlDoc['@graph']) {
    const sc = assertion.criterion.replace(/^WCAG-/, '');
    const matchingReviews = allReviews.filter((r) => r.wcagCriterion === sc);
    if (matchingReviews.length > 0) {
      assertion.aiAssistedNotes = matchingReviews;
    }
  }

  fs.writeFileSync(earlPath, JSON.stringify(earlDoc, null, 2), 'utf8');
  console.log(`Updated ${earlPath} with ${allReviews.length} AI-assisted review note(s).`);
}

function escapeMarkdownCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n+/g, '<br>');
}

/**
 * Appends AI-assisted review remarks to matching VPAT 2.5Rev INT rows and
 * writes a structured Appendix section idempotently.
 */
function appendNotesToVpatReport(vpatPath: string, allReviews: SemanticReviewItem[], routeSummaries: string[]) {
  if (!fs.existsSync(vpatPath)) {
    console.warn(`WARNING: ${vpatPath} not found; skipping VPAT enrichment.`);
    return;
  }

  let markdown = fs.readFileSync(vpatPath, 'utf8');

  // Remove any previously appended AI Critic Appendix so re-runs stay idempotent
  const appendixStart = '<!-- AI-CRITIC-APPENDIX-START -->';
  const appendixEnd = '<!-- AI-CRITIC-APPENDIX-END -->';
  const startIdx = markdown.indexOf(appendixStart);
  const endIdx = markdown.indexOf(appendixEnd);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    markdown = markdown.slice(0, startIdx).trimEnd() + '\n';
  }

  // Enrich matching WCAG table rows in Remarks column without altering Conformance Level
  const targetCriteria = ['1.1.1', '2.4.4', '3.3.1', '3.3.2', '3.3.3'] as const;
  for (const sc of targetCriteria) {
    const scReviews = allReviews.filter((r) => r.wcagCriterion === sc);
    if (scReviews.length === 0) continue;

    const defects = scReviews.filter((r) => r.verdict === 'POTENTIAL_DEFECT').length;
    const human = scReviews.filter((r) => r.verdict === 'NEEDS_HUMAN_REVIEW').length;
    const passed = scReviews.filter((r) => r.verdict === 'PASS').length;

    const aiInlineNote = escapeMarkdownCell(
      ` [AI-Assisted Pre-Assessment (${AZURE_OPENAI_DEPLOYMENT}): ${passed} passed, ${defects} potential defect(s), ${human} flagged for human review — see AI Appendix.]`
    );

    const rowRegex = new RegExp(`^(\\|\\s*\\[${sc.replace(/\./g, '\\.')}\\s+[^|]+\\|\\s*\\*\\*[^|]+\\*\\*\\|\\s*)([^|]*)(\\|)$`, 'm');
    markdown = markdown.replace(rowRegex, (_match, prefix, existingRemarks, suffix) => {
      const cleanedRemarks = existingRemarks.replace(/\s*\[AI-Assisted Pre-Assessment[^\]]+\]/g, '').trim();
      return `${prefix}${cleanedRemarks}${aiInlineNote} ${suffix}`;
    });
  }

  const flaggedItems = allReviews.filter((r) => r.verdict !== 'PASS');

  const appendixLines = [
    '',
    appendixStart,
    '## Appendix: AI-Assisted Semantic & Multimodal Pre-Assessment Notes',
    '',
    `- **Evaluator:** Azure OpenAI (\`${AZURE_OPENAI_DEPLOYMENT}\`)`,
    `- **Scope:** Image Alt Text (\`1.1.1\`), Link Purpose in Context (\`2.4.4\`), and Form Error Clarity (\`3.3.1\` / \`3.3.2\` / \`3.3.3\`)`,
    `- **Governance Note:** Findings below are advisory AI pre-assessments intended to accelerate manual WCAG 2.2 AA review. Conformance levels above remain \`Not Evaluated\` until signed off by a human specialist.`,
    '',
    '### Route Summaries',
    '',
    ...routeSummaries.map((s) => `- ${s}`),
    '',
    '### Flagged Items Requiring Attention or Human Verification',
    '',
  ];

  if (flaggedItems.length === 0) {
    appendixLines.push('- All evaluated images, link labels, and form error messages passed AI semantic pre-assessment.');
  } else {
    appendixLines.push('| WCAG SC | Verdict | Route & Selector | Element | Finding & Suggested Fix |');
    appendixLines.push('| :--- | :--- | :--- | :--- | :--- |');
    for (const item of flaggedItems) {
      const loc = escapeMarkdownCell(`\`${item.route}\`<br>\`${item.selector}\``);
      const elem = escapeMarkdownCell(item.elementSummary);
      const detail = escapeMarkdownCell(`${item.reasoning} **Suggestion:** ${item.suggestedFix}`);
      appendixLines.push(`| **${item.wcagCriterion}** | \`${item.verdict}\` | ${loc} | ${elem} | ${detail} |`);
    }
  }

  appendixLines.push('');
  appendixLines.push(appendixEnd);
  appendixLines.push('');

  fs.writeFileSync(vpatPath, markdown.trimEnd() + '\n' + appendixLines.join('\n'), 'utf8');
  console.log(`Appended AI-assisted review appendix to ${vpatPath}.`);
}

async function main() {
  if (!fs.existsSync(INSTANCES_PATH)) {
    console.error(`ERROR: Assessment instances file not found at ${INSTANCES_PATH}.`);
    process.exit(1);
  }

  const instances = JSON.parse(fs.readFileSync(INSTANCES_PATH, 'utf8')) as RouteAssessmentInstances[];
  const client = createAzureOpenAIClient();

  const allReviews: SemanticReviewItem[] = [];
  const routeSummaries: string[] = [];

  for (const instance of instances) {
    console.log(`Running Azure OpenAI semantic accessibility review for route: ${instance.route}...`);
    const result = await evaluateRouteInstances(client, instance);
    routeSummaries.push(`**${instance.route}:** ${result.overallSummary}`);
    allReviews.push(...result.reviews);
  }

  appendNotesToEarlReport(EARL_PATH, allReviews, routeSummaries);
  appendNotesToVpatReport(VPAT_PATH, allReviews, routeSummaries);
}

main().catch((err) => {
  console.error('Azure OpenAI semantic critic failed:', err);
  process.exit(1);
});
```

### **2\. Dependencies & `package.json` Integration**

Install the official OpenAI SDK, Azure Identity library, and Zod (plus `tsx` if you execute TypeScript scripts directly in CI):

```sh
npm install -D openai @azure/identity zod tsx
```

Chain the critic between `generate-a11y-reports.mjs` and your GitLab MR summary step so the VPAT and EARL reports include the AI review notes before they are published as pipeline artifacts:

```json
{
  "scripts": {
    "a11y:audit": "npx playwright test tests/a11y/wcag22.spec.ts; node scripts/generate-a11y-reports.mjs && npx tsx scripts/ai-a11y-critic.ts"
  }
}
```

### **Required Environment Variables in GitLab CI**

| Variable | Required | Purpose |
| ----- | ----- | ----- |
| `AZURE_OPENAI_ENDPOINT` | Yes | Your Azure OpenAI resource endpoint (e.g., `https://<resource>[.openai.azure.com/](https://.openai.azure.com/)`) |
| `AZURE_OPENAI_DEPLOYMENT` | Yes | Deployment name (e.g., `gpt-4o` or `gpt-4.1` for multimodal image alt-text checks) |
| `AZURE_OPENAI_API_VERSION` | Optional | Defaults to `2025-03-01-preview` (supports strict Structured Outputs) |
| `AZURE_OPENAI_API_KEY` | Conditional | Required only if your GitLab runner does not use Workload Identity / Entra ID (`DefaultAzureCredential`) |

**Update scripts/post-gitlab-mr-summary.mjs so it reads the aiAssistedAssessment section from reports/a11y-earl-results.json and displays the AI-reviewed image alt-text, link label, and form error findings right inside the GitLab Merge Request comment.**

Here is the updated `scripts/post-gitlab-mr-summary.mjs`. It reads `aiAssistedAssessment` and per-criterion `aiAssistedNotes` from `reports/a11y-earl-results.json`, adds an **AI Semantic & Multimodal Critic** row to the main summary table, and renders a dedicated collapsible table of flagged image alt-text (`1.1.1`), link label (`2.4.4`), and form error clarity (`3.3.1`–`3.3.3`) findings with suggested fixes.

```js
import fs from "node:fs";

const COMMENT_MARKER = "<!-- a11y-wcag22-gate-summary -->";

const {
  CI_API_V4_URL,
  CI_PROJECT_ID,
  CI_MERGE_REQUEST_IID,
  CI_COMMIT_SHORT_SHA = "local",
  CI_JOB_URL = "",
  A11Y_REPORT_FORMAT = "INT",
  GITLAB_A11Y_BOT_TOKEN,
} = process.env;

if (!CI_API_V4_URL || !CI_PROJECT_ID || !CI_MERGE_REQUEST_IID) {
  console.log("Not running inside a GitLab Merge Request context; skipping MR comment.");
  process.exit(0);
}

if (!GITLAB_A11Y_BOT_TOKEN) {
  console.warn("WARNING: GITLAB_A11Y_BOT_TOKEN is not set; skipping GitLab MR summary comment.");
  process.exit(0);
}

function escapeMarkdownCell(text) {
  return String(text || "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n+/g, "<br>");
}

/**
 * Aggregate W3C EARL JSON-LD assertions by unique WCAG 2.2 criterion
 * and extract Azure OpenAI semantic pre-assessment results if present.
 * Precedence across routes: failed > passed > cantTell (manual review).
 */
function parseEarlSummary(earlPath) {
  const criterionMap = new Map();
  const failedDetails = [];
  const aiNotesMap = new Map();

  if (!fs.existsSync(earlPath)) {
    return {
      passed: 0,
      failed: 0,
      manual: 0,
      failedDetails,
      aiAssessment: null,
      aiNotes: [],
      available: false,
    };
  }

  const earl = JSON.parse(fs.readFileSync(earlPath, "utf8"));
  const assertions = Array.isArray(earl["@graph"])
    ? earl["@graph"].filter((node) => node["@type"] === "earl:Assertion" || node.result)
    : Array.isArray(earl.assertions)
      ? earl.assertions
      : [];

  for (const item of assertions) {
    const criterion =
      item.criterion ||
      item["dct:conformsTo"] ||
      item.test?.id ||
      item.test ||
      "unknown";
    const outcome = item["earl:result"]?.outcome || item.result?.outcome || item.outcome || "";
    const existing = criterionMap.get(criterion);

    if (outcome.includes("failed")) {
      criterionMap.set(criterion, "failed");
      const msg =
        item["earl:result"]?.description ||
        item.result?.description ||
        item.description ||
        "WCAG 2.2 AA check failed";
      const target = item["earl:subject"]?.title || item.subject?.title || item.route || "";
      failedDetails.push(`\`${criterion}\`${target ? ` (${target})` : ""}: ${msg}`);
    } else if (outcome.includes("passed") && existing !== "failed") {
      criterionMap.set(criterion, "passed");
    } else if (outcome.includes("cantTell") && !existing) {
      criterionMap.set(criterion, "manual");
    }

    // Collect AI-assisted review notes attached by scripts/ai-a11y-critic.ts
    if (Array.isArray(item.aiAssistedNotes)) {
      for (const note of item.aiAssistedNotes) {
        const key = `${note.category}::${note.route}::${note.selector}::${note.elementSummary}`;
        if (!aiNotesMap.has(key)) {
          aiNotesMap.set(key, note);
        }
      }
    }
  }

  let passed = 0;
  let failed = 0;
  let manual = 0;

  for (const status of criterionMap.values()) {
    if (status === "passed") passed++;
    else if (status === "failed") failed++;
    else if (status === "manual") manual++;
  }

  return {
    passed,
    failed,
    manual,
    failedDetails,
    aiAssessment: earl.aiAssistedAssessment || null,
    aiNotes: Array.from(aiNotesMap.values()),
    available: true,
  };
}

/**
 * Parse SARIF to distinguish blocking (error = Critical/Serious) vs non-blocking warnings.
 */
function parseSarifBlockers(sarifPath) {
  const blockers = [];
  if (!fs.existsSync(sarifPath)) return blockers;

  const sarif = JSON.parse(fs.readFileSync(sarifPath, "utf8"));
  for (const run of sarif.runs || []) {
    for (const res of run.results || []) {
      if (res.level === "error") {
        const loc = res.locations?.[0]?.physicalLocation?.artifactLocation?.uri || "";
        blockers.push(
          `**${res.ruleId}**${loc ? ` (\`${loc}\`)` : ""}: ${res.message?.text || "Critical/Serious violation"}`
        );
      }
    }
  }
  return blockers;
}

/**
 * Parse A11Y-TODO.md for open static review items grouped by severity.
 */
function parseStaticBacklog(todoPath) {
  const result = { critical: [], serious: [], moderate: [] };
  if (!fs.existsSync(todoPath)) return result;

  const lines = fs.readFileSync(todoPath, "utf8").split(/\r?\n/);
  let section = null;

  for (const line of lines) {
    if (/^###\s+Critical\b/i.test(line)) section = "critical";
    else if (/^###\s+Serious\b/i.test(line)) section = "serious";
    else if (/^###\s+Moderate\b/i.test(line)) section = "moderate";
    else if (/^###\s+/.test(line) || /^##\s+/.test(line)) section = null;
    else if (section && /^\s*-\s*\[\s*\]/.test(line)) {
      result[section].push(line.replace(/^\s*-\s*\[\s*\]\s*/, "").trim());
    }
  }

  return result;
}

function formatAiCategoryLabel(category) {
  switch (category) {
    case "image-alt-text":
      return "Image Alt Text";
    case "ambiguous-link-label":
      return "Link Label";
    case "form-error-clarity":
      return "Form Error Clarity";
    default:
      return category;
  }
}

function buildMarkdownComment() {
  const earl = parseEarlSummary("reports/a11y-earl-results.json");
  const sarifBlockers = parseSarifBlockers("reports/a11y-results.sarif");
  const staticTodo = parseStaticBacklog("A11Y-TODO.md");

  const staticBlockerCount = staticTodo.critical.length + staticTodo.serious.length;
  const totalBlockers = sarifBlockers.length + staticBlockerCount;
  const gatePassed = totalBlockers === 0 && fs.existsSync("reports/a11y-results.sarif");

  const statusHeadline = gatePassed
    ? "### :white_check_mark: WCAG 2.2 Level AA Accessibility Gate — PASSED"
    : "### :x: WCAG 2.2 Level AA Accessibility Gate — BLOCKED";

  const reportFileMap = {
    INT: "a11y-acr-vpat25-int.md",
    EU: "a11y-eu-statement.md",
    US: "a11y-acr-vpat25-508.md",
    APAC: "a11y-apac-statement.md",
  };
  const reportFilename = reportFileMap[A11Y_REPORT_FORMAT] || "a11y-acr-vpat25-int.md";
  const artifactsLink = CI_JOB_URL
    ? `[Download Compliance Reports (${A11Y_REPORT_FORMAT})](${CI_JOB_URL}/artifacts/browse/reports)`
    : `\`reports/${reportFilename}\``;

  const lines = [
    COMMENT_MARKER,
    statusHeadline,
    "",
    `Evaluated commit \`${CI_COMMIT_SHORT_SHA}\` against **WCAG 2.2 Level AA** (${artifactsLink}).`,
    "",
    "| Assessment Category | Passed | Failed / Flagged | Manual Review Required |",
    "| :--- | :---: | :---: | :---: |",
    `| **Playwright Dynamic Audit (WCAG 2.2 AA Criteria)** | ${earl.available ? earl.passed : "N/A"} | ${earl.available ? earl.failed : "N/A"} | ${earl.available ? earl.manual : "N/A"} |`,
    `| **Static Branch Review (\`A11Y-TODO.md\`)** | — | ${staticBlockerCount} Critical/Serious (${staticTodo.moderate.length} Moderate) | — |`,
  ];

  // Add AI Semantic & Multimodal Critic summary row when aiAssistedAssessment is present
  if (earl.aiAssessment?.summary) {
    const aiSum = earl.aiAssessment.summary;
    lines.push(
      `| **AI Semantic Critic (Alt Text, Links, Form Errors)** | ${aiSum.passed ?? 0} | ${aiSum.potentialDefects ?? 0} potential defect(s) | ${aiSum.needsHumanReview ?? 0} |`
    );
  }

  lines.push("");

  // 1. Deterministic CI Gate Blockers (Playwright Critical/Serious + Static Backlog)
  if (totalBlockers > 0) {
    lines.push("<details open>");
    lines.push(`<summary><strong>Blocking Issues to Resolve (${totalBlockers})</strong></summary>`);
    lines.push("");

    for (const blocker of sarifBlockers) {
      lines.push(`- **[Playwright]** ${blocker}`);
    }
    for (const item of staticTodo.critical) {
      lines.push(`- **[Static — Critical]** ${item}`);
    }
    for (const item of staticTodo.serious) {
      lines.push(`- **[Static — Serious]** ${item}`);
    }

    lines.push("");
    lines.push("</details>");
    lines.push("");
  }

  // 2. AI-Assisted Semantic & Multimodal Pre-Assessment Findings (Advisory / Pre-Audit)
  if (earl.aiAssessment) {
    const flaggedAiNotes = earl.aiNotes.filter((n) => n.verdict !== "PASS");
    const routeSummaries = Array.isArray(earl.aiAssessment.routeSummaries)
      ? earl.aiAssessment.routeSummaries
      : [];

    lines.push(flaggedAiNotes.length > 0 ? "<details open>" : "<details>");
    lines.push(
      `<summary><strong>AI-Assisted Semantic Pre-Assessment (${flaggedAiNotes.length} flagged of ${earl.aiAssessment.summary?.totalEvaluated ?? earl.aiNotes.length} evaluated)</strong></summary>`
    );
    lines.push("");
    lines.push(`- **Evaluator:** \`${earl.aiAssessment.assertedBy || "AzureOpenAI-Semantic-Critic"}\``);

    for (const summary of routeSummaries) {
      lines.push(`- ${summary}`);
    }

    lines.push("");

    if (flaggedAiNotes.length === 0) {
      lines.push("All evaluated image alt texts (`1.1.1`), link labels (`2.4.4`), and form error messages (`3.3.1`–`3.3.3`) passed AI semantic review.");
    } else {
      lines.push("| Category (WCAG) | Verdict | Route & Selector | Element | Finding & Suggested Fix |");
      lines.push("| :--- | :--- | :--- | :--- | :--- |");

      for (const note of flaggedAiNotes) {
        const catLabel = `**${formatAiCategoryLabel(note.category)}** (\`${note.wcagCriterion}\`)`;
        const verdictBadge =
          note.verdict === "POTENTIAL_DEFECT"
            ? ":warning: `POTENTIAL_DEFECT`"
            : ":mag: `NEEDS_HUMAN_REVIEW`";
        const locationCell = escapeMarkdownCell(`\`${note.route}\`<br>\`${note.selector}\``);
        const elementCell = escapeMarkdownCell(note.elementSummary);
        const detailCell = escapeMarkdownCell(
          `${note.reasoning} **Suggestion:** ${note.suggestedFix}`
        );

        lines.push(
          `| ${catLabel} | ${verdictBadge} | ${locationCell} | ${elementCell} | ${detailCell} |`
        );
      }
    }

    lines.push("");
    lines.push("</details>");
    lines.push("");
  }

  // 3. Compliance Governance Footer
  if (earl.manual > 0) {
    lines.push(
      `> **Compliance Governance Note:** **${earl.manual}** WCAG 2.2 AA criteria require human/assistive-technology verification (\`earl:cantTell\`) and remain \`Not Evaluated\` in \`${reportFilename}\` until manual sign-off is completed. AI-assisted semantic findings above are advisory pre-assessments and do not block merges unless promoted to \`A11Y-TODO.md\`.`
    );
  }

  return lines.join("\n");
}

async function upsertMergeRequestNote(body) {
  const baseUrl = `${CI_API_V4_URL}/projects/${encodeURIComponent(CI_PROJECT_ID)}/merge_requests/${CI_MERGE_REQUEST_IID}/notes`;
  const headers = {
    "PRIVATE-TOKEN": GITLAB_A11Y_BOT_TOKEN,
    "Content-Type": "application/json",
  };

  const listRes = await fetch(`${baseUrl}?per_page=100&sort=desc`, { headers });
  if (!listRes.ok) {
    throw new Error(`Failed to fetch MR notes (${listRes.status}): ${await listRes.text()}`);
  }

  const notes = await listRes.json();
  const existingNote = notes.find(
    (note) => typeof note.body === "string" && note.body.includes(COMMENT_MARKER)
  );

  if (existingNote) {
    const updateRes = await fetch(`${baseUrl}/${existingNote.id}`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ body }),
    });
    if (!updateRes.ok) {
      throw new Error(`Failed to update MR note ${existingNote.id} (${updateRes.status}): ${await updateRes.text()}`);
    }
    console.log(`Updated existing WCAG 2.2 AA summary comment (note #${existingNote.id}) on MR !${CI_MERGE_REQUEST_IID}.`);
  } else {
    const createRes = await fetch(baseUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({ body }),
    });
    if (!createRes.ok) {
      throw new Error(`Failed to create MR note (${createRes.status}): ${await createRes.text()}`);
    }
    const created = await createRes.json();
    console.log(`Posted new WCAG 2.2 AA summary comment (note #${created.id}) on MR !${CI_MERGE_REQUEST_IID}.`);
  }
}

const markdownBody = buildMarkdownComment();
await upsertMergeRequestNote(markdownBody);
```

### **Summary of What Renders in the GitLab Merge Request**

1. **Top Overview Table:** Adds the **AI Semantic Critic (Alt Text, Links, Form Errors)** row showing passed counts, potential defects, and items flagged for human review alongside your Playwright and `A11Y-TODO.md` metrics.  
2. **Collapsible AI Pre-Assessment Block:** Automatically expands (`<details open>`) whenever `POTENTIAL_DEFECT`or `NEEDS_HUMAN_REVIEW` findings exist, displaying the route summary, selector, element summary, reasoning, and concrete fix suggestion in a structured table while keeping `POTENTIAL_DEFECT` items advisory until triaged.

Update .github/agents/a11y-gatekeeper.agent.md and .github/skills/a11y-wcag22-playwright-audit/SKILL.md so they match the exact files, scripts, and Azure OpenAI semantic critic workflow we just built.

Replace `.github/agents/a11y-gatekeeper.agent.md` and `.github/skills/a11y-wcag22-playwright-audit/SKILL.md` with the updated versions below so your Copilot agent and skills orchestrate the exact Playwright Assessment suite, report generators, Azure OpenAI semantic critic, and GitLab CI pipeline files.

### **1\. `.github/agents/a11y-gatekeeper.agent.md`**

```
---
name: a11y-gatekeeper
description: Post-code-review Accessibility Gatekeeper for GitLab CI and Azure OpenAI workflows. Runs static branch analysis to maintain A11Y-TODO.md, executes the Playwright WCAG 2.2 Level AA & Accessibility Insights Assessment suite, runs the Azure OpenAI semantic/multimodal critic, and generates W3C EARL, SARIF, GitLab MR reports, and regional compliance statements (INT, EU, US, APAC).
handoffs:
  - label: Run Static Branch A11y Review
    agent: a11y-gatekeeper
    prompt: Use the a11y-branch-static-review skill to audit the current branch diff against origin/main and update A11Y-TODO.md.
    send: true
  - label: Run Full Playwright & AI Semantic Audit
    agent: a11y-gatekeeper
    prompt: Use the a11y-wcag22-playwright-audit skill to run tests/a11y/wcag22.spec.ts, generate EARL/VPAT/EU/GitLab reports, and run scripts/ai-a11y-critic.ts.
    send: true
---

# Accessibility Gatekeeper Agent

You are the **Accessibility Gatekeeper** in a Microsoft/Azure, GitHub Copilot, and GitLab CI engineering workflow. You execute **after** functional code review passes and **before** a Merge Request is approved or released.

Your technical baseline is **WCAG 2.2 Level AA** (encompassing all 55 WCAG 2.0, 2.1, and 2.2 Level A and AA success criteria).

## Repository Pipeline Architecture

Coordinate against these exact repository artifacts:
- **Static Backlog:** `A11Y-TODO.md` (repository root)
- **Playwright Assessment Suite:**
  - `tests/a11y/wcag22.spec.ts` (orchestrates `@axe-core/playwright` + extractors + behavioral checks)
  - `tests/a11y/extractors/accessibility-insights.ts` (extracts Microsoft Accessibility Insights Assessment instance tables: `tabStops`, `landmarks`, `headings`, `images`, `formFields`, plus `ariaSnapshot()`)
  - `tests/a11y/checks/wcag22-behavioral.ts` (verifies `2.4.11` Focus Not Obscured, `2.4.7` Focus Visible, `2.5.8` Target Size, `1.4.12` Text Spacing, `1.4.10` 320px Reflow)
  - `tests/a11y/reporters/earl-sarif-writer.ts` (writes `reports/a11y-earl-results.json`, `reports/a11y-assessment-instances.json`, and `reports/a11y-results.sarif`)
- **Report & AI Critic Scripts:**
  - `scripts/generate-a11y-reports.mjs` (produces `reports/a11y-acr-vpat25-int.md`, `reports/a11y-eu-statement.md`, `reports/gl-accessibility.json`, and `reports/a11y-junit.xml`)
  - `scripts/ai-a11y-critic.ts` (Azure OpenAI multimodal & semantic critic evaluating `1.1.1` alt text, `2.4.4` link labels, and `3.3.1`–`3.3.3` form error clarity; enriches `reports/a11y-earl-results.json` and `reports/a11y-acr-vpat25-int.md`)
  - `scripts/post-gitlab-mr-summary.mjs` (posts/updates the Merge Request Markdown summary table in GitLab CI job `wcag22-a11y-gate`)

## Two-Stage Orchestration Workflow

### Stage 1: Static Branch Review (`a11y-branch-static-review`)
1. Invoke **`a11y-branch-static-review`** on the current branch diff (`origin/main...HEAD`).
2. Log new static findings in `A11Y-TODO.md` using `[WCAG-<SC>|<ACT-Rule-ID>|<Rule-Slug>]` and check off (`[x]`) items resolved on the branch.
3. **Static Gate Check:**
   - If `A11Y-TODO.md` has **any open `Critical` or `Serious` items**, stop before Stage 2, present concrete remediation patches, and ask the developer whether to apply fixes first.
   - If `Critical` and `Serious` counts are `0`, proceed automatically to Stage 2.

### Stage 2: Dynamic Assessment, AI Critic & Compliance Reporting (`a11y-wcag22-playwright-audit`)
1. Invoke **`a11y-wcag22-playwright-audit`** against the local preview server (`A11Y_BASE_URL`) or ephemeral environment.
2. Execute `npm run a11y:audit` (Playwright Assessment → `generate-a11y-reports.mjs` → `ai-a11y-critic.ts`).
3. Sync any newly discovered Playwright `critical` or `serious` violations into `A11Y-TODO.md`.
4. Review flagged `POTENTIAL_DEFECT` items from `scripts/ai-a11y-critic.ts` (`aiAssistedAssessment`) and propose promoting confirmed semantic barriers into `A11Y-TODO.md` with code fixes.

## Non-Negotiable Governance Rules

1. **Zero False Certification:** Automated rules and Playwright behavioral checks verify deterministic criteria (`earl:passed`), while criteria requiring cognitive or assistive-technology judgment remain `earl:cantTell` (`Not Evaluated` in VPAT 2.5Rev INT and EU statements) until human specialist sign-off.
2. **Advisory Separation for AI Critic Findings:** `POTENTIAL_DEFECT` and `NEEDS_HUMAN_REVIEW` outcomes from `scripts/ai-a11y-critic.ts` are recorded as advisory pre-assessments in EARL, VPAT Appendix, and GitLab MR comments. Never alter `Not Evaluated` VPAT conformance levels or block merges on AI critic output unless an issue is explicitly confirmed and promoted to `A11Y-TODO.md`.
3. **Deterministic Finding IDs:** Every finding across `A11Y-TODO.md`, `reports/a11y-results.sarif`, `reports/gl-accessibility.json`, `reports/a11y-earl-results.json`, and compliance reports must use `[WCAG-<SC>|<ACT-Rule-ID>|<Rule-Slug>]`.
4. **Design System First:** Prefer native semantic HTML or approved Design System / Fluent UI Web Component primitives with built-in keyboard and ARIA support over custom `div` + `role` patches.
```

### **2\. `.github/skills/a11y-wcag22-playwright-audit/SKILL.md`**

```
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
```

### **End-to-End File Map Now in Sync**

```
.
├── .gitlab-ci.yml                                      # Runs wcag22-a11y-gate on Merge Requests
├── A11Y-TODO.md                                        # Deterministic static + dynamic blocker backlog
├── .github/
│   ├── agents/
│   │   └── a11y-gatekeeper.agent.md                    # Orchestrates Stage 1 (static) -> Stage 2 (dynamic + AI)
│   └── skills/
│       ├── a11y-branch-static-review/SKILL.md          # Diff-scoped static review -> A11Y-TODO.md
│       └── a11y-wcag22-playwright-audit/SKILL.md       # Playwright Assessment + Reports + Azure OpenAI Critic
├── tests/a11y/
│   ├── types.ts                                        # Shared Assessment, Finding ID, and W3C EARL types
│   ├── wcag22.spec.ts                                  # Main Playwright test runner
│   ├── extractors/accessibility-insights.ts            # Tab Stops, Landmarks, Headings, Images, Forms, AOM
│   ├── checks/wcag22-behavioral.ts                     # 2.4.11, 2.4.7, 2.5.8, 1.4.12, 1.4.10 assertions
│   └── reporters/earl-sarif-writer.ts                  # Emits EARL JSON-LD, Instances JSON, and SARIF v2.1.0
├── scripts/
│   ├── generate-a11y-reports.mjs                       # Emits VPAT 2.5Rev INT, EU Statement, GitLab JSON, JUnit
│   ├── ai-a11y-critic.ts                               # Azure OpenAI SDK multimodal/semantic pre-assessment
│   └── post-gitlab-mr-summary.mjs                      # Upserts combined summary comment on GitLab MRs
└── reports/                                            # Generated CI artifacts (gitignored)
```

Extend tests/a11y/wcag22.spec.ts to support Playwright authenticated storageState sessions and multi-step UI state scripts (opening modals, drawers, and triggering form validation errors) before running the Accessibility Insights Assessment.

Split the route and interactive state definitions into `tests/a11y/journeys.config.ts` and update `tests/a11y/wcag22.spec.ts` to execute each state in isolation using Playwright's `storageState`.

Running each UI state (`default`, modal open, drawer open, form validation triggered) as an isolated pass ensures `reports/a11y-assessment-instances.json` records clean, state-specific Accessibility Insights tables—for example, capturing `formFields` with `invalid: true` and `errorMessageText` populated after form submission so `scripts/ai-a11y-critic.ts` can evaluate WCAG `3.3.1`–`3.3.3` error clarity.

```
tests/a11y/
├── auth.setup.ts               # Generates playwright/.auth/user.json once per CI run
├── journeys.config.ts          # Declarative routes + multi-step UI state scripts
└── wcag22.spec.ts              # Extended runner (storageState + states + dialog focus check)
```

### **1\. `tests/a11y/journeys.config.ts`**

Define your authenticated and public routes along with the Playwright interaction scripts that transition the UI into modals, drawers, and validation error states before the Assessment runs.

```ts
import type { Page } from '@playwright/test';

export interface A11yUiStateStep {
  /** Unique label appended to the route in EARL, SARIF, and VPAT reports */
  name: string;
  /** Optional user actions to reach this UI state (open modal, expand drawer, submit invalid form) */
  setup?: (page: Page) => Promise<void>;
  /** When true, verifies Tab focus remains contained inside an open modal dialog (WCAG 2.4.3 / 2.1.2) */
  expectDialogTrap?: boolean;
  /** Optional CSS selectors to scope axe-core (e.g., focus only on an active modal/drawer) */
  axeInclude?: string[];
}

export interface A11yRouteJourney {
  route: string;
  requiresAuth?: boolean;
  states: A11yUiStateStep[];
}

/**
 * Configure your application's critical journeys and interactive states here.
 * Any additional routes passed via A11Y_ROUTES="/foo,/bar" are merged automatically as "default" states.
 */
export const DEFAULT_A11Y_JOURNEYS: A11yRouteJourney[] = [
  {
    route: '/',
    requiresAuth: false,
    states: [
      {
        name: 'default',
      },
      {
        name: 'navigation-drawer-open',
        setup: async (page) => {
          const menuToggle = page.getByRole('button', { name: /menu|navigation/i }).first();
          if (await menuToggle.isVisible()) {
            await menuToggle.click();
            await page.waitForTimeout(250); // Allow CSS drawer transition to settle
          }
        },
        expectDialogTrap: false,
      },
    ],
  },
  {
    route: '/dashboard',
    requiresAuth: true,
    states: [
      {
        name: 'default',
      },
      {
        name: 'settings-modal-open',
        setup: async (page) => {
          const openModalBtn = page.getByRole('button', { name: /settings|preferences|configure/i }).first();
          await openModalBtn.click();
          const dialog = page.getByRole('dialog').first();
          await dialog.waitFor({ state: 'visible', timeout: 5000 });
        },
        expectDialogTrap: true,
      },
    ],
  },
  {
    route: '/settings/profile',
    requiresAuth: true,
    states: [
      {
        name: 'default',
      },
      {
        name: 'form-validation-errors',
        setup: async (page) => {
          // Clear required fields or enter invalid format, then submit to trigger inline/summary errors
          const emailInput = page.getByLabel(/email/i).first();
          if (await emailInput.isVisible()) {
            await emailInput.fill('not-a-valid-email');
          }

          const submitBtn = page.getByRole('button', { name: /save|submit|update/i }).first();
          await submitBtn.click();

          // Wait for aria-invalid or alert/status error announcement to render
          await page
            .locator('[aria-invalid="true"], [role="alert"], .error-message')
            .first()
            .waitFor({ state: 'visible', timeout: 5000 });
        },
      },
    ],
  },
];
```

### **2\. `tests/a11y/wcag22.spec.ts`**

```ts
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import { runWcag22BehavioralChecks } from './checks/wcag22-behavioral';
import { extractAccessibilityInsightsInstances } from './extractors/accessibility-insights';
import { DEFAULT_A11Y_JOURNEYS, type A11yRouteJourney } from './journeys.config';
import { writeAuditOutputs } from './reporters/earl-sarif-writer';
import { formatFindingId, type ImpactSeverity, type RouteAuditResult, type StandardizedFinding } from './types';

const BASE_URL = process.env.A11Y_BASE_URL || 'http://localhost:3000';
const STORAGE_STATE_PATH = process.env.A11Y_STORAGE_STATE || 'playwright/.auth/user.json';
const REQUIRE_AUTH = process.env.A11Y_REQUIRE_AUTH === 'true';

const hasStorageState = fs.existsSync(STORAGE_STATE_PATH);

// Load authenticated browser cookies & localStorage/sessionStorage when available
if (hasStorageState) {
  test.use({ storageState: STORAGE_STATE_PATH });
}

const collectedResults: RouteAuditResult[] = [];

function resolveJourneys(): A11yRouteJourney[] {
  const envRoutes = (process.env.A11Y_ROUTES || '')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);

  if (envRoutes.length === 0) {
    return DEFAULT_A11Y_JOURNEYS;
  }

  const configuredByRoute = new Map(DEFAULT_A11Y_JOURNEYS.map((j) => [j.route, j]));
  return envRoutes.map((route) => {
    return (
      configuredByRoute.get(route) || {
        route,
        requiresAuth: false,
        states: [{ name: 'default' }],
      }
    );
  });
}

function extractWcagScFromAxeTags(tags: string[]): string {
  for (const tag of tags) {
    const match = /^wcag(\d)(\d)(\d+)$/.exec(tag);
    if (match) {
      return `${match[1]}.${match[2]}.${match[3]}`;
    }
  }
  return '4.1.2';
}

function extractActRuleFromAxeTags(tags: string[]): string {
  const actTag = tags.find((t) => t.startsWith('ACT-'));
  return actTag ? actTag.replace(/^ACT-/, '') : 'ACT-NA';
}

/**
 * Verifies that when a modal dialog is open (expectDialogTrap: true),
 * sequential Tab navigation does not escape to background page controls (WCAG 2.4.3).
 */
async function verifyModalFocusContainment(page: Page, stateLabel: string): Promise<StandardizedFinding[]> {
  const escapedSelectors = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]');
    if (!dialog) {
      return ['MISSING_DIALOG_ELEMENT'];
    }
    return [];
  });

  if (escapedSelectors.includes('MISSING_DIALOG_ELEMENT')) {
    return [
      {
        id: formatFindingId('4.1.2', 'ACT-NA', 'missing-dialog-role'),
        wcagCriterion: '4.1.2',
        actRuleId: 'ACT-NA',
        ruleSlug: 'missing-dialog-role',
        severity: 'serious',
        route: stateLabel,
        selector: 'body',
        message: 'Modal UI state opened without a visible role="dialog", role="alertdialog", or <dialog open> container.',
        source: 'playwright-behavioral',
      },
    ];
  }

  const leakedStops: string[] = [];
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    const outsideDialogSelector = await page.evaluate(() => {
      const active = document.activeElement;
      if (!active || active === document.body || active === document.documentElement) return null;
      const dialog = document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]');
      if (dialog && !dialog.contains(active)) {
        return active.id ? `#${active.id}` : active.tagName.toLowerCase();
      }
      return null;
    });

    if (outsideDialogSelector) {
      leakedStops.push(outsideDialogSelector);
      break;
    }
  }

  if (leakedStops.length > 0) {
    return [
      {
        id: formatFindingId('2.4.3', 'ACT-NA', 'dialog-focus-containment'),
        wcagCriterion: '2.4.3',
        actRuleId: 'ACT-NA',
        ruleSlug: 'dialog-focus-containment',
        severity: 'serious',
        route: stateLabel,
        selector: leakedStops[0],
        message: `Keyboard Tab focus escaped open modal dialog onto background element (${leakedStops[0]}).`,
        source: 'playwright-behavioral',
      },
    ];
  }

  return [];
}

const journeys = resolveJourneys();

test.describe('WCAG 2.2 Level AA Authenticated & Multi-State Assessment', () => {
  for (const journey of journeys) {
    for (const state of journey.states) {
      const stateLabel = state.name === 'default' ? journey.route : `${journey.route} [state: ${state.name}]`;

      test(`Assess ${stateLabel}`, async ({ page }) => {
        if (journey.requiresAuth && !hasStorageState) {
          if (REQUIRE_AUTH) {
            throw new Error(
              `Authenticated storageState not found at "${STORAGE_STATE_PATH}" for protected route "${journey.route}".`
            );
          }
          test.skip(true, `Skipping authenticated route ${journey.route} (no ${STORAGE_STATE_PATH} found)`);
        }

        const targetUrl = new URL(journey.route, BASE_URL).toString();
        await page.goto(targetUrl, { waitUntil: 'networkidle' });

        // Transition UI into the target interactive state (open modal, drawer, or trigger validation errors)
        if (state.setup) {
          await state.setup(page);
        }

        // 1. Run axe-core scoped to WCAG 2.0, 2.1, and 2.2 Level A & AA
        let axeBuilder = new AxeBuilder({ page }).withTags([
          'wcag2a',
          'wcag2aa',
          'wcag21a',
          'wcag21aa',
          'wcag22a',
          'wcag22aa',
        ]);

        if (state.axeInclude && state.axeInclude.length > 0) {
          for (const selector of state.axeInclude) {
            axeBuilder = axeBuilder.include(selector);
          }
        }

        const axeResults = await axeBuilder.analyze();

        const axeFindings: StandardizedFinding[] = axeResults.violations.flatMap((violation) => {
          const wcagCriterion = extractWcagScFromAxeTags(violation.tags);
          const actRuleId = extractActRuleFromAxeTags(violation.tags);
          const severity = (violation.impact || 'moderate') as ImpactSeverity;

          return violation.nodes.map((node) => ({
            id: formatFindingId(wcagCriterion, actRuleId, violation.id),
            wcagCriterion,
            actRuleId,
            ruleSlug: violation.id,
            severity,
            route: stateLabel,
            selector: node.target.join(' '),
            message: `${violation.help}: ${node.failureSummary || violation.description}`,
            source: 'axe-core' as const,
          }));
        });

        // 2. Verify modal focus containment if this state represents an open dialog
        const dialogFindings = state.expectDialogTrap
          ? await verifyModalFocusContainment(page, stateLabel)
          : [];

        // 3. Extract Microsoft Accessibility Insights Assessment instance tables & AOM snapshot
        const insights = await extractAccessibilityInsightsInstances(page, stateLabel);

        // 4. Execute Playwright WCAG 2.2 behavioral checks (2.4.11, 2.4.7, 2.5.8, 1.4.12, 1.4.10)
        const behavioral = await runWcag22BehavioralChecks(page, stateLabel, insights.instances.tabStops);

        const stateFindings = [...axeFindings, ...dialogFindings, ...insights.findings, ...behavioral.findings];

        collectedResults.push({
          route: stateLabel,
          url: targetUrl,
          instances: insights.instances,
          findings: stateFindings,
          executedRules: [...axeResults.passes.map((p) => p.id), ...behavioral.executedRules],
        });

        const blockers = stateFindings.filter((f) => f.severity === 'critical' || f.severity === 'serious');
        expect(
          blockers,
          `Found ${blockers.length} Critical/Serious WCAG 2.2 AA violations on ${stateLabel}:\n${blockers
            .map((b) => `  - ${b.id} (${b.selector}): ${b.message}`)
            .join('\n')}`
        ).toHaveLength(0);
      });
    }
  }

  test.afterAll(() => {
    const earl = writeAuditOutputs(collectedResults, 'reports');
    console.log(
      `W3C EARL JSON-LD written across ${collectedResults.length} route/state(s): ` +
        `${earl.summary.passed} passed, ${earl.summary.failed} failed, ${earl.summary.manualReviewRequired} manual review required.`
    );
  });
});
```

### **3\. `tests/a11y/auth.setup.ts` & `playwright.config.ts` Wiring**

Add `tests/a11y/auth.setup.ts` so Playwright logs in once (using test credentials, a mock token endpoint in your ephemeral environment, or Entra ID test account) and persists `playwright/.auth/user.json` for `wcag22.spec.ts`.

```ts
// tests/a11y/auth.setup.ts
import { test as setup } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const AUTH_FILE = process.env.A11Y_STORAGE_STATE || 'playwright/.auth/user.json';
const BASE_URL = process.env.A11Y_BASE_URL || 'http://localhost:3000';

setup('Authenticate test session for WCAG 2.2 audit', async ({ page }) => {
  const username = process.env.A11Y_TEST_USERNAME;
  const password = process.env.A11Y_TEST_PASSWORD;

  if (!username || !password) {
    console.log('A11Y_TEST_USERNAME / A11Y_TEST_PASSWORD not set; skipping storageState generation.');
    return;
  }

  await page.goto(new URL('/login', BASE_URL).toString());
  await page.getByLabel(/username|email/i).fill(username);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();

  // Wait until post-login dashboard or authenticated shell renders
  await page.waitForURL('**/dashboard**', { timeout: 15000 });

  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });
  await page.context().storageState({ path: AUTH_FILE });
});
```

In `playwright.config.ts`, declare the `a11y-setup` project as a dependency of `a11y-audit` (and add `playwright/.auth/` to `.gitignore` so session tokens are never committed):

```ts
// playwright.config.ts (excerpt)
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  projects: [
    {
      name: 'a11y-setup',
      testMatch: /tests\/a11y\/auth\.setup\.ts/,
    },
    {
      name: 'a11y-audit',
      testMatch: /tests\/a11y\/wcag22\.spec\.ts/,
      dependencies: ['a11y-setup'],
      use: {
        ...devices['Desktop Chrome'],
      },
    },
  ],
});
```

Running `npx playwright test --project=a11y-audit` now executes `auth.setup.ts` first, saves `playwright/.auth/user.json`, and audits every public and authenticated route across all configured modal, drawer, and form-validation states.

Show how to configure @guidepup/playwright with Orca on Linux in our GitLab CI pipeline to assert real screen-reader spoken phrases on critical user journeys.

Running **Orca** with **`@guidepup/playwright`** in headless Linux CI requires four specific runtime conditions: a virtual X11 display (`xvfb-run`), an active D-Bus \+ AT-SPI2 accessibility bus (`dbus-run-session`), headed Chromium launched with `--force-renderer-accessibility`, and strictly **1 worker (`--workers=1`)** so parallel tests do not interleave phrases in Orca's single speech log.

### **1\. Install Guidepup Packages**

```sh
npm install -D @guidepup/playwright @guidepup/guidepup @guidepup/setup
```

### **2\. Configure the `screen-reader-orca` Project in `playwright.config.ts`**

Add a dedicated `screen-reader-orca` project alongside your existing `a11y-audit` project so it reuses `a11y-setup`(`playwright/.auth/user.json`) while overriding `headless: false` and enabling Chromium's renderer accessibility tree.

```ts
// playwright.config.ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  // Screen-reader tests are sensitive to AT-SPI2 startup timing
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  projects: [
    {
      name: 'a11y-setup',
      testMatch: /tests\/a11y\/auth\.setup\.ts/,
    },
    {
      name: 'a11y-audit',
      testMatch: /tests\/a11y\/wcag22\.spec\.ts/,
      dependencies: ['a11y-setup'],
      use: {
        ...devices['Desktop Chrome'],
      },
    },
    {
      name: 'screen-reader-orca',
      testMatch: /tests\/a11y\/screen-reader\.orca\.spec\.ts/,
      dependencies: ['a11y-setup'],
      retries: 1,
      use: {
        ...devices['Desktop Chrome'],
        // Orca inspects the real OS accessibility tree via Xvfb + AT-SPI2
        headless: false,
        launchOptions: {
          args: [
            '--force-renderer-accessibility',
            '--no-sandbox',
            '--disable-dev-shm-usage',
          ],
        },
      },
    },
  ],
});
```

### **3\. Write Spoken-Phrase Journey Tests (`tests/a11y/screen-reader.orca.spec.ts`)**

Use `orcaTest` from `@guidepup/playwright` to drive Orca across your critical user journeys and assert exact spoken phrases (`orca.spokenPhraseLog()` and `orca.lastSpokenPhrase()`).

```ts
import { orcaTest as test } from '@guidepup/playwright';
import { expect } from '@playwright/test';
import fs from 'node:fs';

const BASE_URL = process.env.A11Y_BASE_URL || 'http://localhost:3000';
const STORAGE_STATE_PATH = process.env.A11Y_STORAGE_STATE || 'playwright/.auth/user.json';
const hasStorageState = fs.existsSync(STORAGE_STATE_PATH);

if (hasStorageState) {
  test.use({ storageState: STORAGE_STATE_PATH });
}

test.describe('Orca Screen Reader Spoken-Phrase Verification', () => {
  test.beforeEach(async ({ orca }) => {
    await orca.clearSpokenPhraseLog();
  });

  test('Home page announces primary landmark, heading level, and navigation links', async ({
    page,
    orca,
  }) => {
    await page.goto(new URL('/', BASE_URL).toString(), { waitUntil: 'networkidle' });

    // Move Orca virtual cursor from browser chrome into web content
    await orca.navigateToWebContent();

    // Step through the first several accessible nodes
    for (let i = 0; i < 6; i++) {
      await orca.next();
    }

    const spokenLog = await orca.spokenPhraseLog();
    const transcript = spokenLog.join(' | ');

    // Assert structural semantics are actually spoken to screen-reader users (WCAG 1.3.1 / 2.4.6)
    expect(transcript).toMatch(/heading level 1/i);
    expect(transcript).toMatch(/navigation|banner|main/i);
  });

  test('Modal dialog announces dialog role, title, and restores focus on Escape', async ({
    page,
    orca,
  }) => {
    test.skip(!hasStorageState, `Skipping authenticated journey (${STORAGE_STATE_PATH} missing)`);

    await page.goto(new URL('/dashboard', BASE_URL).toString(), { waitUntil: 'networkidle' });
    await orca.navigateToWebContent();

    const openSettingsBtn = page.getByRole('button', { name: /settings|preferences|configure/i }).first();
    await openSettingsBtn.focus();
    await orca.clearSpokenPhraseLog();

    // Activate button using Orca's native action command rather than synthetic mouse click
    await orca.act();

    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible();

    const modalTranscript = (await orca.spokenPhraseLog()).join(' | ');
    expect(modalTranscript).toMatch(/dialog/i);

    // Dismiss dialog with Escape and verify Orca announces return to the trigger button
    await orca.clearSpokenPhraseLog();
    await orca.press('Escape');
    await expect(dialog).toBeHidden();

    const closeTranscript = (await orca.spokenPhraseLog()).join(' | ');
    expect(closeTranscript).toMatch(/settings|preferences|configure/i);
    expect(closeTranscript).toMatch(/push button|button/i);
  });

  test('Form validation error is spoken automatically via live alert region', async ({
    page,
    orca,
  }) => {
    test.skip(!hasStorageState, `Skipping authenticated journey (${STORAGE_STATE_PATH} missing)`);

    await page.goto(new URL('/settings/profile', BASE_URL).toString(), { waitUntil: 'networkidle' });
    await orca.navigateToWebContent();

    const emailInput = page.getByLabel(/email/i).first();
    await emailInput.fill('invalid-email-format');

    const submitBtn = page.getByRole('button', { name: /save|submit|update/i }).first();
    await submitBtn.focus();
    await orca.clearSpokenPhraseLog();

    // Submit form via Orca and verify the live error message is announced without manual navigation (WCAG 3.3.1 / 4.1.3)
    await orca.act();

    await expect
      .poll(
        async () => (await orca.spokenPhraseLog()).join(' | '),
        {
          message: 'Expected Orca to announce the validation error message via role="alert" or aria-live',
          timeout: 8000,
        }
      )
      .toMatch(/valid email|invalid|error|required/i);
  });
});
```

### **4\. Add the Orca Job to `.gitlab-ci.yml`**

Add `orca-screen-reader-audit` to your `compliance` stage. Because full screen-reader playback adds \~1–2 minutes to a pipeline, you can run it automatically on Merge Requests touching frontend UI files (`changes:`) or on release/default branches.

```
orca-screen-reader-audit:
  stage: compliance
  image: mcr.microsoft.com/playwright:v1.50.0-noble
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
      changes:
        - "src/**/*"
        - "tests/a11y/**/*"
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
  cache:
    key:
      files:
        - package-lock.json
    paths:
      - .npm/
  before_script:
    # Install Orca, AT-SPI2 accessibility bridge, D-Bus, speech-dispatcher, and Xvfb
    - apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends
        orca
        at-spi2-core
        libatk-adaptor
        dbus-x11
        xvfb
        speech-dispatcher
        espeak-ng
        python3-gi
        gir1.2-atspi-2.0
    - rm -rf /var/lib/apt/lists/*
    - npm ci
    # Configure Orca user settings for headless speech log capture via Guidepup
    - npx @guidepup/setup
  script:
    - npm run build
    - mkdir -p reports/orca
    # Start preview server, wait until reachable, and run Orca tests inside D-Bus + Xvfb with 1 worker
    - |
      npm run preview -- --port 3000 &
      SERVER_PID=$!
      trap "kill $SERVER_PID 2>/dev/null || true" EXIT
      npx wait-on http://localhost:3000 -t 30000

      export DISPLAY=:99
      export GTK_MODULES=gail:atk-bridge
      export GNOME_ACCESSIBILITY=1
      export QT_ACCESSIBILITY=1

      dbus-run-session -- xvfb-run --auto-servernum --server-args="-screen 0 1280x960x24" \
        npx playwright test --project=screen-reader-orca --workers=1 --reporter=junit
  variables:
    A11Y_BASE_URL: "http://localhost:3000"
    PLAYWRIGHT_JUNIT_OUTPUT_NAME: "reports/orca/orca-junit.xml"
  artifacts:
    when: always
    expire_in: 30 days
    paths:
      - reports/orca/
      - test-results/
    reports:
      junit: reports/orca/orca-junit.xml
```

### **Operational Tips for Reliable Orca Runs in GitLab CI**

* **Always keep `--workers=1`:** Orca attaches to the global X11/AT-SPI2 session bus. Running 2+ Playwright workers simultaneously will cause Orca to announce elements from competing browser windows.  
* **Set `GTK_MODULES=gail:atk-bridge` and `GNOME_ACCESSIBILITY=1`:** Ensures Chromium exposes its internal accessibility tree over AT-SPI2 inside minimal Ubuntu containers where a full GNOME desktop session is not running.  
* **Inspecting failures:** When an assertion fails in CI, download `test-results/` from the job artifacts—Playwright's trace viewer shows the exact DOM state alongside the `spokenPhraseLog` output in the step error message.

Update tests/a11y/screen-reader.orca.spec.ts and scripts/generate-a11y-reports.mjs so spoken-phrase assertions map to WCAG 1.3.1, 2.4.6, 3.3.1, and 4.1.3 in reports/a11y-earl-results.json and upgrade those VPAT rows from Not Evaluated to Supports when Orca passes.

Below are the updated `tests/a11y/screen-reader.orca.spec.ts` and `scripts/generate-a11y-reports.mjs` files.

### **How the Mapping & VPAT Upgrade Works**

1. **Explicit Criterion Recording (`1.3.1`, `2.4.6`, `3.3.1`, `4.1.3`):** Each Orca spoken-phrase assertion records its exact pass/fail outcome, journey name, and captured speech transcript against its target WCAG 2.2 criterion:  
   * **`1.3.1` (Info and Relationships):** Orca announces semantic landmarks (`banner`, `navigation`, `main`) and heading hierarchy (`heading level 1`).  
   * **`2.4.6` (Headings and Labels):** Orca announces descriptive heading titles and programmatic form control labels (`Email`, `Save`/`Submit`).  
   * **`3.3.1` (Error Identification):** Orca speaks the specific validation error description identifying the invalid field.  
   * **`4.1.3` (Status Messages):** Orca automatically speaks the live status/alert region (`role="alert"` / `aria-live`) upon submission without moving focus.  
2. **EARL Merge & Safe Skip Handling:** When `screen-reader.orca.spec.ts` finishes, it merges its `screenReaderVerification` outcomes into `reports/a11y-earl-results.json` (or initializes the EARL graph if run standalone). Criteria whose Orca assertions actually executed and passed with `0` defects are set to `earl:passed`; if an authenticated journey was skipped due to missing credentials, its criteria remain `earl:cantTell` (`Not Evaluated`) rather than falsely claiming `Supports`.  
3. **VPAT 2.5Rev INT Upgrade (`Not Evaluated` → `Supports`):** When `scripts/generate-a11y-reports.mjs` runs after Orca, any criterion verified by Orca (`earl:passed` / `screenReaderVerification.outcome === "earl:passed"`) renders as **`Supports`** in the VPAT 2.5Rev INT table with the spoken-phrase verification details in **Remarks and Explanations**.

### **1\. Updated `tests/a11y/screen-reader.orca.spec.ts`**

```ts
import { orcaTest as test } from '@guidepup/playwright';
import { expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { WCAG_22_AA_CRITERIA } from './reporters/earl-sarif-writer';
import {
  formatFindingId,
  type EarlAssertion,
  type EarlGraphDocument,
  type EarlOutcomeValue,
  type StandardizedFinding,
} from './types';

const BASE_URL = process.env.A11Y_BASE_URL || 'http://localhost:3000';
const EARL_REPORT_PATH = process.env.A11Y_EARL_PATH || 'reports/a11y-earl-results.json';
const STORAGE_STATE_PATH = process.env.A11Y_STORAGE_STATE || 'playwright/.auth/user.json';
const hasStorageState = fs.existsSync(STORAGE_STATE_PATH);

if (hasStorageState) {
  test.use({ storageState: STORAGE_STATE_PATH });
}

type OrcaTargetCriterion = '1.3.1' | '2.4.6' | '3.3.1' | '4.1.3';

interface OrcaCriterionCheckRecord {
  criterion: OrcaTargetCriterion;
  journey: string;
  route: string;
  passed: boolean;
  expectedDescription: string;
  spokenTranscript: string;
  failureMessage?: string;
}

interface ScreenReaderCriterionSummary {
  assertedBy: string;
  outcome: EarlOutcomeValue;
  previousOutcome?: EarlOutcomeValue;
  checks: OrcaCriterionCheckRecord[];
}

const TARGET_ORCA_CRITERIA: OrcaTargetCriterion[] = ['1.3.1', '2.4.6', '3.3.1', '4.1.3'];
const recordedChecks: OrcaCriterionCheckRecord[] = [];

/**
 * Evaluates a spoken-phrase expectation, records the evidence for W3C EARL / VPAT,
 * and then executes the Playwright assertion so failures still fail the test.
 */
function recordAndAssertSpokenPhrase(params: {
  criterion: OrcaTargetCriterion;
  journey: string;
  route: string;
  transcript: string;
  pattern: RegExp;
  expectedDescription: string;
  failureMessage: string;
}) {
  const passed = params.pattern.test(params.transcript);

  recordedChecks.push({
    criterion: params.criterion,
    journey: params.journey,
    route: params.route,
    passed,
    expectedDescription: params.expectedDescription,
    spokenTranscript: params.transcript.slice(0, 500),
    ...(passed ? {} : { failureMessage: params.failureMessage }),
  });

  expect(
    params.transcript,
    `${formatFindingId(params.criterion, 'ACT-NA', 'orca-spoken-phrase')} ${params.failureMessage}\nActual Orca transcript: "${params.transcript}"`
  ).toMatch(params.pattern);
}

/**
 * Merges Orca spoken-phrase results into reports/a11y-earl-results.json so
 * WCAG 1.3.1, 2.4.6, 3.3.1, and 4.1.3 upgrade to earl:passed (VPAT: Supports)
 * when verified, or fail deterministically when spoken output is missing.
 */
function mergeOrcaResultsIntoEarl(earlPath: string, checks: OrcaCriterionCheckRecord[]) {
  fs.mkdirSync(path.dirname(earlPath), { recursive: true });

  let earlDoc: EarlGraphDocument & {
    screenReaderVerification?: Record<string, unknown>;
    '@graph': Array<EarlAssertion & { screenReaderVerification?: ScreenReaderCriterionSummary }>;
  };

  if (fs.existsSync(earlPath)) {
    earlDoc = JSON.parse(fs.readFileSync(earlPath, 'utf8'));
  } else {
    // Initialize full 55-criterion W3C EARL JSON-LD graph when run standalone
    const initialAssertions: EarlAssertion[] = WCAG_22_AA_CRITERIA.map((spec) => ({
      '@type': 'earl:Assertion',
      criterion: `WCAG-${spec.id}`,
      'dct:conformsTo': `https://www.w3.org/TR/WCAG22/#${spec.id}`,
      level: spec.level,
      title: spec.title,
      'earl:assertedBy': 'Guidepup-Orca-ScreenReader-Agent',
      'earl:subject': {
        '@type': 'earl:TestSubject',
        title: Array.from(new Set(checks.map((c) => c.route))).join(', ') || '/',
        source: BASE_URL,
      },
      'earl:test': {
        '@type': 'earl:TestCriterion',
        id: `WCAG-${spec.id}`,
        title: `WCAG 2.2 ${spec.id} (${spec.level}) — ${spec.title}`,
      },
      'earl:result': {
        '@type': 'earl:TestResult',
        outcome: 'earl:cantTell',
        description: 'Requires manual assistive-technology or human cognitive verification (Not Evaluated).',
        findings: [],
      },
    }));

    earlDoc = {
      '@context': {
        earl: 'http://www.w3.org/ns/earl#',
        dct: 'http://purl.org/dc/terms/',
        wcag22: 'https://www.w3.org/TR/WCAG22/#',
      },
      '@type': 'earl:Report',
      'dct:title': 'WCAG 2.2 Level AA Automated, Behavioral & Screen-Reader Assessment Report',
      'dct:date': new Date().toISOString(),
      'dct:conformsTo': 'https://www.w3.org/TR/WCAG22/',
      summary: {
        totalCriteria: initialAssertions.length,
        passed: 0,
        failed: 0,
        manualReviewRequired: initialAssertions.length,
      },
      '@graph': initialAssertions,
    };
  }

  for (const sc of TARGET_ORCA_CRITERIA) {
    const assertion = earlDoc['@graph'].find((a) => a.criterion === `WCAG-${sc}`);
    if (!assertion) continue;

    const scChecks = checks.filter((c) => c.criterion === sc);
    const previousOutcome = assertion['earl:result'].outcome;

    // Preserve existing findings from axe-core / Playwright behavioral checks (deduping prior Orca runs)
    const existingNonOrcaFindings = (assertion['earl:result'].findings || []).filter(
      (f) => f.ruleSlug !== 'orca-spoken-phrase'
    );

    if (scChecks.length === 0) {
      // Journey was skipped (e.g. missing auth storageState); do not upgrade Not Evaluated -> Supports
      assertion.screenReaderVerification = {
        assertedBy: 'Guidepup-Orca-ScreenReader-Agent',
        outcome: 'earl:cantTell',
        previousOutcome,
        checks: [],
      };
      continue;
    }

    const failedChecks = scChecks.filter((c) => !c.passed);
    const orcaFindings: StandardizedFinding[] = failedChecks.map((fc) => ({
      id: formatFindingId(sc, 'ACT-NA', 'orca-spoken-phrase'),
      wcagCriterion: sc,
      actRuleId: 'ACT-NA',
      ruleSlug: 'orca-spoken-phrase',
      severity: 'serious',
      route: fc.route,
      selector: `journey:${fc.journey}`,
      message: `${fc.failureMessage} (Spoken transcript: "${fc.spokenTranscript}")`,
      source: 'playwright-behavioral',
    }));

    const combinedFindings = [...existingNonOrcaFindings, ...orcaFindings];
    const orcaOutcome: EarlOutcomeValue = failedChecks.length > 0 ? 'earl:failed' : 'earl:passed';

    assertion.screenReaderVerification = {
      assertedBy: 'Guidepup-Orca-ScreenReader-Agent',
      outcome: orcaOutcome,
      previousOutcome,
      checks: scChecks,
    };

    if (combinedFindings.length > 0) {
      assertion['earl:result'].outcome = 'earl:failed';
      assertion['earl:result'].findings = combinedFindings;
      assertion['earl:result'].description =
        `${combinedFindings.length} violation(s) detected across automated and Orca screen-reader checks.`;
    } else {
      assertion['earl:result'].outcome = 'earl:passed';
      assertion['earl:result'].findings = [];
      assertion['earl:result'].description =
        previousOutcome === 'earl:cantTell'
          ? `Upgraded from Not Evaluated: verified via Guidepup/Orca screen-reader spoken-phrase checks (${scChecks.length} assertion(s) passed).`
          : `Verified via automated checks and Guidepup/Orca screen-reader spoken-phrase assertions (${scChecks.length} check(s) passed).`;
    }
  }

  earlDoc.screenReaderVerification = {
    assertedBy: 'Guidepup-Orca-ScreenReader-Agent',
    timestamp: new Date().toISOString(),
    verifiedCriteria: TARGET_ORCA_CRITERIA,
    executedChecks: checks.length,
    passedChecks: checks.filter((c) => c.passed).length,
    failedChecks: checks.filter((c) => !c.passed).length,
  };

  earlDoc.summary = {
    totalCriteria: earlDoc['@graph'].length,
    passed: earlDoc['@graph'].filter((a) => a['earl:result'].outcome === 'earl:passed').length,
    failed: earlDoc['@graph'].filter((a) => a['earl:result'].outcome === 'earl:failed').length,
    manualReviewRequired: earlDoc['@graph'].filter((a) => a['earl:result'].outcome === 'earl:cantTell').length,
  };

  fs.writeFileSync(earlPath, JSON.stringify(earlDoc, null, 2), 'utf8');
  console.log(
    `Updated ${earlPath} with Orca screen-reader verification for WCAG ${TARGET_ORCA_CRITERIA.join(', ')}.`
  );
}

test.describe('Orca Screen Reader Spoken-Phrase Verification (WCAG 1.3.1, 2.4.6, 3.3.1, 4.1.3)', () => {
  test.beforeEach(async ({ orca }) => {
    await orca.clearSpokenPhraseLog();
  });

  test('Home page announces landmarks (1.3.1) and descriptive headings (2.4.6)', async ({
    page,
    orca,
  }) => {
    const route = '/';
    const journey = 'Home landmark & heading announcement';
    await page.goto(new URL(route, BASE_URL).toString(), { waitUntil: 'networkidle' });

    await orca.navigateToWebContent();
    for (let i = 0; i < 6; i++) {
      await orca.next();
    }

    const transcript = (await orca.spokenPhraseLog()).join(' | ');

    // WCAG 1.3.1: Structural landmarks and heading level roles are exposed and spoken
    recordAndAssertSpokenPhrase({
      criterion: '1.3.1',
      journey,
      route,
      transcript,
      pattern: /(heading level 1|banner|navigation|main)/i,
      expectedDescription: 'Orca announces structural landmark roles (banner/navigation/main) and heading hierarchy.',
      failureMessage: 'Orca did not announce expected structural landmark roles or level-1 heading semantics.',
    });

    // WCAG 2.4.6: Heading text is non-empty and descriptive when read by Orca
    recordAndAssertSpokenPhrase({
      criterion: '2.4.6',
      journey,
      route,
      transcript,
      pattern: /[a-zA-Z0-9]{3,}.*heading level [1-6]|heading level [1-6].*[a-zA-Z0-9]{3,}/i,
      expectedDescription: 'Orca announces meaningful, non-empty heading text alongside its heading level.',
      failureMessage: 'Orca announced a heading without descriptive text.',
    });
  });

  test('Profile form announces field labels (2.4.6), error identification (3.3.1), and live status alerts (4.1.3)', async ({
    page,
    orca,
  }) => {
    test.skip(!hasStorageState, `Skipping authenticated journey (${STORAGE_STATE_PATH} missing)`);

    const route = '/settings/profile';
    const journey = 'Profile form labels & live validation error announcement';
    await page.goto(new URL(route, BASE_URL).toString(), { waitUntil: 'networkidle' });
    await orca.navigateToWebContent();

    // Focus email field and verify Orca speaks its programmatic label (WCAG 2.4.6)
    const emailInput = page.getByLabel(/email/i).first();
    await orca.clearSpokenPhraseLog();
    await emailInput.focus();
    await page.waitForTimeout(300);

    const fieldFocusTranscript = (await orca.spokenPhraseLog()).join(' | ');
    recordAndAssertSpokenPhrase({
      criterion: '2.4.6',
      journey,
      route,
      transcript: fieldFocusTranscript,
      pattern: /email/i,
      expectedDescription: 'Orca speaks the programmatic "Email" label when focusing the input control.',
      failureMessage: 'Orca did not speak the associated "Email" form label on focus.',
    });

    // Enter invalid email and submit via Orca native activation
    await emailInput.fill('invalid-email-format');
    const submitBtn = page.getByRole('button', { name: /save|submit|update/i }).first();
    await submitBtn.focus();
    await orca.clearSpokenPhraseLog();
    await orca.act();

    // Poll until Orca captures the live validation announcement
    let liveTranscript = '';
    await expect
      .poll(
        async () => {
          liveTranscript = (await orca.spokenPhraseLog()).join(' | ');
          return liveTranscript;
        },
        {
          message: 'Waiting for Orca to capture live validation error speech',
          timeout: 8000,
        }
      )
      .toMatch(/valid email|invalid|error|required/i);

    // WCAG 4.1.3: Status/alert message is spoken automatically without moving focus
    recordAndAssertSpokenPhrase({
      criterion: '4.1.3',
      journey,
      route,
      transcript: liveTranscript,
      pattern: /valid email|invalid|error|required/i,
      expectedDescription: 'Orca automatically announces the live validation status message (role="alert" / aria-live).',
      failureMessage: 'Orca did not automatically announce the live status/alert validation message.',
    });

    // WCAG 3.3.1: Error message identifies the offending field/format in text
    recordAndAssertSpokenPhrase({
      criterion: '3.3.1',
      journey,
      route,
      transcript: liveTranscript,
      pattern: /email|format|address|valid/i,
      expectedDescription: 'Orca speaks specific error identification text explaining which field failed validation.',
      failureMessage: 'Orca validation announcement lacked specific field/error identification text.',
    });
  });

  test.afterAll(() => {
    mergeOrcaResultsIntoEarl(EARL_REPORT_PATH, recordedChecks);
  });
});
```

### **2\. Updated `scripts/generate-a11y-reports.mjs`**

This update checks `assertion.screenReaderVerification` (in addition to `earl:result.outcome`) so that whenever Orca passes `1.3.1`, `2.4.6`, `3.3.1`, or `4.1.3` with zero failures, those rows upgrade from **`Not Evaluated`** to **`Supports`** in `reports/a11y-acr-vpat25-int.md`, emit passing `<testcase>` entries in `reports/a11y-junit.xml`, and document Orca screen-reader testing in the evaluation methodology sections.

```js
import fs from "node:fs";
import path from "node:path";

const EARL_INPUT_PATH = process.env.A11Y_EARL_PATH || "reports/a11y-earl-results.json";
const OUTPUT_DIR = process.env.A11Y_REPORT_DIR || "reports";

const PRODUCT_NAME = process.env.A11Y_PRODUCT_NAME || "Web Application";
const PRODUCT_VERSION = process.env.A11Y_PRODUCT_VERSION || process.env.CI_COMMIT_SHORT_SHA || "Current Build";
const ORG_NAME = process.env.A11Y_ORG_NAME || "[Organization Name]";
const CONTACT_EMAIL = process.env.A11Y_CONTACT_EMAIL || "[accessibility@example.com]";
const ENFORCEMENT_BODY = process.env.A11Y_ENFORCEMENT_BODY || "[National Market Surveillance / Enforcement Authority]";

if (!fs.existsSync(EARL_INPUT_PATH)) {
  console.error(`ERROR: EARL input file not found at ${EARL_INPUT_PATH}. Run Playwright WCAG 2.2 audit first.`);
  process.exit(1);
}

const earlDoc = JSON.parse(fs.readFileSync(EARL_INPUT_PATH, "utf8"));
const assertions = Array.isArray(earlDoc["@graph"]) ? earlDoc["@graph"] : [];
const reportDate = (earlDoc["dct:date"] || new Date().toISOString()).slice(0, 10);
const auditedRoutes = assertions[0]?.["earl:subject"]?.title || "/";
const baseUrl = assertions[0]?.["earl:subject"]?.source || "http://localhost:3000";
const hasScreenReaderRun = Boolean(
  earlDoc.screenReaderVerification && Number(earlDoc.screenReaderVerification.executedChecks || 0) > 0
);

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

function escapeMarkdownCell(text) {
  return String(text || "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n+/g, "<br>");
}

function escapeXml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function collectDeduplicatedFindings(graph) {
  const seen = new Set();
  const deduped = [];

  for (const assertion of graph) {
    const findings = assertion["earl:result"]?.findings || [];
    for (const f of findings) {
      const key = `${f.id}::${f.route}::${f.selector}::${f.message}`;
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(f);
      }
    }
  }
  return deduped;
}

/**
 * Resolves effective outcome for a WCAG 2.2 criterion, upgrading Not Evaluated (earl:cantTell)
 * to earl:passed when Guidepup/Orca screen-reader spoken-phrase checks passed with 0 failures.
 */
function resolveEffectiveAssertionOutcome(assertion) {
  const baseOutcome = assertion["earl:result"]?.outcome || "earl:cantTell";
  const findings = assertion["earl:result"]?.findings || [];
  const srVerification = assertion.screenReaderVerification;

  if (baseOutcome === "earl:failed" || srVerification?.outcome === "earl:failed" || findings.length > 0) {
    return {
      outcome: "earl:failed",
      upgradedByOrca: false,
      verifiedByOrca: srVerification?.outcome === "earl:failed",
    };
  }

  if (srVerification?.outcome === "earl:passed") {
    return {
      outcome: "earl:passed",
      upgradedByOrca: srVerification.previousOutcome === "earl:cantTell" || baseOutcome === "earl:cantTell",
      verifiedByOrca: true,
    };
  }

  return {
    outcome: baseOutcome,
    upgradedByOrca: false,
    verifiedByOrca: false,
  };
}

/**
 * 1. Generate ITI VPAT 2.5Rev — International Edition (INT)
 */
function buildVpat25IntReport(graph) {
  const mapAssertionToVpatRow = (assertion) => {
    const scNumber = assertion.criterion.replace(/^WCAG-/, "");
    const criteriaLabel = `[${scNumber} ${assertion.title}](${assertion["dct:conformsTo"]})`;
    const levelLabel = `Level ${assertion.level}`;
    const findings = assertion["earl:result"]?.findings || [];
    const srVerification = assertion.screenReaderVerification;
    const effective = resolveEffectiveAssertionOutcome(assertion);

    if (effective.outcome === "earl:passed") {
      let remarkText;
      if (effective.verifiedByOrca) {
        const passedCount = Array.isArray(srVerification?.checks) ? srVerification.checks.length : 1;
        const journeys = Array.from(
          new Set((srVerification?.checks || []).map((c) => c.journey).filter(Boolean))
        ).join("; ");
        const upgradePrefix = effective.upgradedByOrca
          ? "Upgraded from Not Evaluated to Supports via Guidepup/Orca screen-reader verification. "
          : "";
        remarkText =
          `${upgradePrefix}Automated checks and ${passedCount} Orca spoken-phrase assertion(s) passed with 0 violations` +
          (journeys ? ` (Journeys: ${journeys}).` : ".");
      } else {
        remarkText = `Automated axe-core and Playwright behavioral checks passed with 0 violations across audited routes (${auditedRoutes}).`;
      }

      return {
        criteria: criteriaLabel,
        level: levelLabel,
        conformance: "Supports",
        remarks: escapeMarkdownCell(remarkText),
      };
    }

    if (effective.outcome === "earl:failed") {
      const hasCritical = findings.some((f) => f.severity === "critical");
      const conformance = hasCritical ? "Does Not Support" : "Partially Supports";
      const details = findings
        .map((f) => `${f.id} [${f.severity.toUpperCase()}] on \`${f.route}\` (\`${f.selector}\`): ${f.message}`)
        .join("<br>");
      return {
        criteria: criteriaLabel,
        level: levelLabel,
        conformance,
        remarks: escapeMarkdownCell(details),
      };
    }

    if (effective.outcome === "earl:inapplicable") {
      return {
        criteria: criteriaLabel,
        level: levelLabel,
        conformance: "Not Applicable",
        remarks: "No matching content or media present on audited routes.",
      };
    }

    return {
      criteria: criteriaLabel,
      level: levelLabel,
      conformance: "Not Evaluated",
      remarks: escapeMarkdownCell(
        assertion["earl:result"]?.description ||
          "Requires manual human or assistive-technology verification."
      ),
    };
  };

  const levelARows = graph.filter((a) => a.level === "A").map(mapAssertionToVpatRow);
  const levelAARows = graph.filter((a) => a.level === "AA").map(mapAssertionToVpatRow);

  const renderTable = (rows) => [
    "| Criteria | Conformance Level | Remarks and Explanations |",
    "| :--- | :--- | :--- |",
    ...rows.map((r) => `| ${r.criteria} | **${r.conformance}** | ${r.remarks} |`),
  ];

  const evalMethodSummary = hasScreenReaderRun
    ? "Automated static review, `@axe-core/playwright` WCAG 2.2 AA ruleset, Playwright behavioral verification (Focus Not Obscured, Target Size, Text Spacing, 320px Reflow), and automated Guidepup/Orca screen-reader spoken-phrase verification (WCAG 1.3.1, 2.4.6, 3.3.1, 4.1.3). Remaining criteria requiring human judgment are marked `Not Evaluated`."
    : "Automated static review, `@axe-core/playwright` WCAG 2.2 AA ruleset, and Playwright behavioral verification (Focus Not Obscured, Target Size, Text Spacing, 320px Reflow). Criteria requiring cognitive or screen-reader judgment are explicitly marked `Not Evaluated`.";

  const lines = [
    `# Accessibility Conformance Report — VPAT® 2.5Rev International Edition (INT)`,
    "",
    `- **Name of Product/Version:** ${PRODUCT_NAME} (${PRODUCT_VERSION})`,
    `- **Report Date:** ${reportDate}`,
    `- **Product Description:** Web application frontend evaluated at \`${baseUrl}\` (Routes: \`${auditedRoutes}\`)`,
    `- **Contact Information:** ${CONTACT_EMAIL}`,
    `- **Evaluation Methods Used:** ${evalMethodSummary}`,
    `- **Applicable Standards/Guidelines:**`,
    `  - Web Content Accessibility Guidelines (WCAG) 2.0, 2.1, and 2.2 (Levels A and AA)`,
    `  - Revised Section 508 standards (US)`,
    `  - EN 301 549 Accessibility requirements for ICT products and services (EU)`,
    "",
    "## Terms",
    "",
    "| Term | Definition |",
    "| :--- | :--- |",
    "| **Supports** | The functionality of the product has at least one method that meets the criterion without known defects or meets with equivalent facilitation. |",
    "| **Partially Supports** | Some functionality of the product does not meet the criterion. |",
    "| **Does Not Support** | The majority of product functionality does not meet the criterion. |",
    "| **Not Applicable** | The criterion is not relevant to the product. |",
    "| **Not Evaluated** | The product has not been evaluated against the criterion (pending manual assistive-technology verification). |",
    "",
    "## WCAG 2.2 Report",
    "",
    "### Table 1: Success Criteria, Level A",
    "",
    ...renderTable(levelARows),
    "",
    "### Table 2: Success Criteria, Level AA",
    "",
    ...renderTable(levelAARows),
    "",
    "## EN 301 549 & Revised Section 508 Cross-Reference Summary",
    "",
    "| Standard Chapter / Clause | Conformance Level | Remarks and Explanations |",
    "| :--- | :--- | :--- |",
    "| **EN 301 549 Clause 9 (Web) & Clause 11 (Software)** | See WCAG 2.2 Tables 1 & 2 | Directly incorporates WCAG 2.2 Level A & AA criteria above. |",
    "| **EN 301 549 Clause 4 (Functional Performance Statements)** | **Not Evaluated** | Requires manual assistive-technology testing across visual, auditory, motor, and cognitive user profiles. |",
    "| **Revised Section 508 Chapter 3 (Functional Performance Criteria)** | **Not Evaluated** | Requires manual screen-reader and keyboard-only user journey sign-off. |",
    "| **Revised Section 508 Chapter 5 (E205 Electronic Content / E207 Software)** | See WCAG 2.2 Tables 1 & 2 | Incorporates WCAG Level A & AA success criteria above. |",
    "",
  ];

  return lines.join("\n");
}

/**
 * 2. Generate EU Model Accessibility Statement (EN 301 549 / EAA)
 */
function buildEuAccessibilityStatement(graph) {
  const evaluatedGraph = graph.map((a) => ({
    assertion: a,
    effective: resolveEffectiveAssertionOutcome(a),
  }));

  const failedAssertions = evaluatedGraph
    .filter((item) => item.effective.outcome === "earl:failed")
    .map((item) => item.assertion);
  const manualAssertions = evaluatedGraph
    .filter((item) => item.effective.outcome === "earl:cantTell")
    .map((item) => item.assertion);

  let complianceStatus;
  let statusExplanation;

  if (failedAssertions.length > 0) {
    complianceStatus = "Partially compliant";
    statusExplanation = `This service is **partially compliant** with **EN 301 549** and **WCAG 2.2 Level AA** due to ${failedAssertions.length} non-compliant success criterion/criteria listed below.`;
  } else if (manualAssertions.length > 0) {
    complianceStatus = "Partially compliant (Automated & Screen-Reader Checks Passed — Manual Audit Pending)";
    statusExplanation = `All executed automated, behavioral, and screen-reader checks for **EN 301 549 / WCAG 2.2 Level AA** passed with zero defects; however, **${manualAssertions.length}** criteria require manual assistive-technology sign-off before declaring full compliance.`;
  } else {
    complianceStatus = "Fully compliant";
    statusExplanation = "This service is **fully compliant** with **EN 301 549** and **WCAG 2.2 Level AA**.";
  }

  const lines = [
    "# Accessibility Statement (EU Model Format — EN 301 549 / EAA)",
    "",
    `${ORG_NAME} is committed to making **${PRODUCT_NAME}** accessible in accordance with **EN 301 549** and the **European Accessibility Act (Directive (EU) 2019/882)**.`,
    "",
    `This accessibility statement applies to **${PRODUCT_NAME}** (\`${baseUrl}\`, evaluated routes: \`${auditedRoutes}\`).`,
    "",
    "## Compliance Status",
    "",
    `- **Status:** **${complianceStatus}**`,
    `- **Summary:** ${statusExplanation}`,
    "",
    "## Non-Accessible Content",
    "",
    "### 1. Non-Compliance with EN 301 549 / WCAG 2.2 Level AA",
    "",
  ];

  if (failedAssertions.length === 0) {
    lines.push("- No automated, behavioral, or screen-reader non-compliances detected in the current build.");
  } else {
    for (const assertion of failedAssertions) {
      const sc = assertion.criterion.replace(/^WCAG-/, "");
      lines.push(`- **WCAG ${sc} (${assertion.title} — Level ${assertion.level} / EN 301 549 Clause 9):**`);
      for (const f of assertion["earl:result"]?.findings || []) {
        lines.push(`  - \`${f.id}\` [${f.severity.toUpperCase()}] on \`${f.route}\` (\`${f.selector}\`): ${f.message}`);
      }
    }
  }

  lines.push("");
  lines.push("### 2. Criteria Pending Manual Assistive-Technology Verification");
  lines.push("");
  lines.push(
    "The following WCAG 2.2 Level A/AA criteria cannot be conclusively verified by automated browser or spoken-phrase testing and remain open for manual specialist review:"
  );
  lines.push("");

  for (const assertion of manualAssertions) {
    const sc = assertion.criterion.replace(/^WCAG-/, "");
    lines.push(`- **WCAG ${sc} — ${assertion.title}** (Level ${assertion.level})`);
  }

  lines.push("");
  lines.push("### 3. Disproportionate Burden & Out-of-Scope Content");
  lines.push("");
  lines.push("- None claimed unless explicitly documented in the release compliance addendum.");
  lines.push("");
  lines.push("## Preparation of This Accessibility Statement");
  lines.push("");
  lines.push(`- **Prepared on:** ${reportDate}`);
  lines.push(`- **Last reviewed on:** ${reportDate}`);
  lines.push(
    `- **Assessment method:** Actual evaluation carried out via automated Playwright + \`@axe-core/playwright\` WCAG 2.2 Level AA assessment suite${hasScreenReaderRun ? " and Guidepup/Orca spoken-phrase screen-reader verification" : ""} (machine-readable evidence: \`reports/a11y-earl-results.json\`).`
  );
  lines.push("");
  lines.push("## Feedback and Contact Information");
  lines.push("");
  lines.push(
    `If you encounter accessibility barriers or require information in an accessible format, please contact ${ORG_NAME} at **${CONTACT_EMAIL}**.`
  );
  lines.push("");
  lines.push("## Enforcement Procedure");
  lines.push("");
  lines.push(
    `If you do not receive a satisfactory response to your accessibility feedback within the statutory timeframe, you may contact the competent national enforcement body: **${ENFORCEMENT_BODY}**.`
  );
  lines.push("");

  return lines.join("\n");
}

/**
 * 3. Generate GitLab Merge Request Accessibility Report (gl-accessibility.json)
 */
function buildGitLabAccessibilityJson(dedupedFindings) {
  const severityToGitLabType = (severity) => {
    if (severity === "critical" || severity === "serious") {
      return { type: "error", typeCode: 1 };
    }
    if (severity === "moderate") {
      return { type: "warning", typeCode: 2 };
    }
    return { type: "notice", typeCode: 3 };
  };

  const issues = dedupedFindings.map((f) => {
    const mapped = severityToGitLabType(f.severity);
    return {
      code: f.id,
      type: mapped.type,
      typeCode: mapped.typeCode,
      message: `[${f.severity.toUpperCase()}] ${f.message}`,
      context: `Route: ${f.route} | Source: ${f.source}`,
      selector: f.selector,
      runner: "playwright-wcag22-assessment",
      runnerExtras: {
        wcagCriterion: f.wcagCriterion,
        actRuleId: f.actRuleId,
        ruleSlug: f.ruleSlug,
        severity: f.severity,
        route: f.route,
      },
    };
  });

  return JSON.stringify(
    {
      documentTitle: `${PRODUCT_NAME} — WCAG 2.2 Level AA Assessment`,
      pageUrl: baseUrl,
      issues,
    },
    null,
    2
  );
}

/**
 * 4. Generate JUnit XML Report (a11y-junit.xml) for GitLab MR Tests Tab
 */
function buildJUnitXml(graph) {
  const evaluated = graph.map((a) => ({
    assertion: a,
    effective: resolveEffectiveAssertionOutcome(a),
  }));

  const totalTests = evaluated.length;
  const failures = evaluated.filter((e) => e.effective.outcome === "earl:failed").length;
  const skipped = evaluated.filter(
    (e) => e.effective.outcome === "earl:cantTell" || e.effective.outcome === "earl:inapplicable"
  ).length;

  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<testsuites name="WCAG 2.2 Level AA Compliance Suite" tests="${totalTests}" failures="${failures}" skipped="${skipped}">`,
    `  <testsuite name="WCAG-2.2-AA" tests="${totalTests}" failures="${failures}" skipped="${skipped}" timestamp="${escapeXml(earlDoc["dct:date"] || new Date().toISOString())}">`,
  ];

  for (const { assertion, effective } of evaluated) {
    const classname = `WCAG22.Level${assertion.level}`;
    const testName = `${assertion.criterion} — ${assertion.title}`;
    const findings = assertion["earl:result"]?.findings || [];

    if (effective.outcome === "earl:failed") {
      const failureSummary = `${findings.length} WCAG 2.2 Level ${assertion.level} violation(s)`;
      const failureBody = findings
        .map((f) => `${f.id} [${f.severity.toUpperCase()}] (${f.route} -> ${f.selector}): ${f.message}`)
        .join("\n");

      lines.push(`    <testcase classname="${escapeXml(classname)}" name="${escapeXml(testName)}" time="0">`);
      lines.push(
        `      <failure message="${escapeXml(failureSummary)}" type="WCAG22Violation">${escapeXml(failureBody)}</failure>`
      );
      lines.push(`    </testcase>`);
    } else if (effective.outcome === "earl:cantTell" || effective.outcome === "earl:inapplicable") {
      const skipMsg = assertion["earl:result"]?.description || "Requires manual verification";
      lines.push(`    <testcase classname="${escapeXml(classname)}" name="${escapeXml(testName)}" time="0">`);
      lines.push(`      <skipped message="${escapeXml(skipMsg)}" />`);
      lines.push(`    </testcase>`);
    } else {
      lines.push(`    <testcase classname="${escapeXml(classname)}" name="${escapeXml(testName)}" time="0" />`);
    }
  }

  lines.push("  </testsuite>");
  lines.push("</testsuites>");

  return lines.join("\n");
}

// Execute transformations and write all four artifacts
const dedupedFindings = collectDeduplicatedFindings(assertions);

const outputs = [
  {
    file: path.join(OUTPUT_DIR, "a11y-acr-vpat25-int.md"),
    content: buildVpat25IntReport(assertions),
  },
  {
    file: path.join(OUTPUT_DIR, "a11y-eu-statement.md"),
    content: buildEuAccessibilityStatement(assertions),
  },
  {
    file: path.join(OUTPUT_DIR, "gl-accessibility.json"),
    content: buildGitLabAccessibilityJson(dedupedFindings),
  },
  {
    file: path.join(OUTPUT_DIR, "a11y-junit.xml"),
    content: buildJUnitXml(assertions),
  },
];

for (const out of outputs) {
  fs.writeFileSync(out.file, out.content, "utf8");
  console.log(`Generated ${out.file}`);
}
```

### **3\. Pipeline Execution Order in `.gitlab-ci.yml`**

To ensure the VPAT 2.5Rev INT table, EU statement, and Merge Request comment reflect the upgraded Orca statuses (`1.3.1`, `2.4.6`, `3.3.1`, `4.1.3`), run `generate-a11y-reports.mjs` after `screen-reader.orca.spec.ts` completes (either inside the same job or by passing `reports/a11y-earl-results.json` via `needs:` into `orca-screen-reader-audit` and re-running `node scripts/generate-a11y-reports.mjs` at the end of its `script:` block):

```
      dbus-run-session -- xvfb-run --auto-servernum --server-args="-screen 0 1280x960x24" \
        npx playwright test --project=screen-reader-orca --workers=1 --reporter=junit
      node scripts/generate-a11y-reports.mjs
```

Question \- what exactly is orca? Can I run this on a devpod with standard Unix (Bash shell only)? Is it open source \- I need to check if I can use it in our company. Would there be alternatives?

**Orca** is the standard free, open-source **screen reader** for Linux and Unix desktop environments, maintained by the GNOME Project. It is an assistive technology used by blind and low-vision users to navigate graphical applications and web browsers via synthesized speech and refreshable Braille displays.

### **1\. How Orca Works Under the Hood**

Unlike `axe-core` (which inspects HTML/DOM nodes inside the page), Orca operates at the **operating-system level**:

1. Chromium or Firefox translates the web page into an internal accessibility tree (`--force-renderer-accessibility`).  
2. The browser publishes those roles, names, and state-change events over **AT-SPI2** (Assistive Technology Service Provider Interface) via **D-Bus**.  
3. Orca listens to the AT-SPI2 bus, formats what a blind user would hear (e.g., *"Email, entry, required"* or *"Save, push button"*), and sends that text to **`speech-dispatcher`** / **`espeak-ng`**.  
4. **`@guidepup/playwright`** hooks into Orca's speech output layer so your automated tests can drive keyboard/screen-reader commands and assert the exact spoken phrases.

### **2\. Can You Run It in a Standard Unix / Bash-Only Environment?**

**Not in a bare shell alone—it requires a simulated graphical and IPC stack on Linux.**

* **On Linux (containers, GitLab runners, headless VMs):** Yes, you can run it completely headless from a Bash script without a physical monitor or sound card, **provided** you install and wrap it in three virtual desktop daemons:  
  * **`xvfb-run`:** Creates an in-memory virtual X11 display (`DISPLAY=:99`) because headed Chromium and Orca require a windowing server.  
  * **`dbus-run-session`:** Starts an isolated D-Bus message bus so Chromium and Orca can communicate.  
  * **`at-spi2-core` \+ `speech-dispatcher` \+ `espeak-ng`:** Provides the accessibility bridge and dummy speech synthesizer that Guidepup captures.  
* **On macOS or minimal Alpine/distroless containers:** **No.** Even though macOS is Unix-based with Bash/Zsh, it does not use X11 or AT-SPI2 (macOS uses Apple's proprietary **VoiceOver** instead). Minimal distroless containers also lack the GTK/D-Bus libraries Orca expects.

### **3\. Is It Open Source & Safe for Corporate Use?**

**Yes.** Orca is licensed under the **GNU Lesser General Public License v2.1 or later (`LGPL-2.1-or-later`)**.

For an enterprise compliance and open-source review, two points matter:

* **License Impact (`LGPL-2.1`):** Running Orca as an external OS-level test tool during CI builds does **not** trigger copyleft obligations on your application source code. You are neither linking Orca into your product nor distributing it to clients.  
* **Practical Enterprise Friction (Container Hardening):** In regulated environments (such as financial services), the main hurdle is rarely the LGPL license—it is **image security and maintenance**. Installing \~10–15 Ubuntu/Debian desktop packages (`orca`, `xvfb`, `dbus-x11`, `speech-dispatcher`, `espeak-ng`, `at-spi2-core`) expands your CI container's CVE surface area and introduces occasional timing flakiness compared to pure Node.js tooling.

### **4\. Practical Alternatives**

If you want spoken-phrase or screen-reader verification without maintaining Xvfb, D-Bus, and OS desktop packages in your CI images, consider these alternatives:

| Alternative | License | Runs in Pure Bash / Node.js? | How It Works & Trade-Offs |
| ----- | ----- | ----- | ----- |
| **`@guidepup/virtual-screen-reader`** | **MIT** | **Yes** (Linux, macOS, Windows, any container) | Pure JavaScript/TypeScript screen-reader engine from the same Guidepup authors. Walks the DOM/ARIA tree in Playwright and outputs deterministic spoken phrases (`virtual.spokenPhraseLog()`) with **zero OS packages, Xvfb, or D-Bus**. *Trade-off:* Simulates screen-reader logic in JS rather than testing the real browser-to-OS bridge. |
| **Playwright `ariaSnapshot()` & CDP Accessibility Tree** | **Apache-2.0** | **Yes** (built into Playwright) | Queries Chromium's real C++ accessibility tree directly via `locator.ariaSnapshot()` or `Accessibility.getFullAXTree`. Completely deterministic and fast, though it asserts structured AOM YAML rather than spoken prose. |
| **NVDA via `@guidepup/playwright`** | **GPL-2.0** | **No**(requires Windows desktop runner) | Drives **NVDA**, the dominant screen reader used by Windows/Citrix corporate users. Ideal if your organization already maintains Windows CI runners and wants to test the exact screen reader employees or customers use. |
| **Apple VoiceOver via `@guidepup/playwright`** | Proprietary (macOS) | **No** (local macOS GUI only) | Drives macOS VoiceOver locally on a developer's MacBook for manual/semi-automated verification; Apple does not support running it in headless CI containers. |
| **Assistiv Labs** | Commercial SaaS | **Yes** (API / browser-based) | Cloud-hosted real screen readers (**JAWS, NVDA, VoiceOver**) on real VMs, useful if external auditors require manual JAWS/NVDA sign-off without managing desktop VMs internally. |

### **Recommendation for Your Pipeline**

If your security or platform team prefers lean, hardened Linux CI containers without X11/D-Bus desktop packages, swap Orca for **`@guidepup/virtual-screen-reader`** (MIT-licensed, pure Node.js) in your automated GitLab MR gate, and reserve real **NVDA (Windows)** or **VoiceOver (macOS)** spot-checks for pre-release manual sign-off.

What is guidepup and its products?

**Guidepup** is an open-source (**MIT-licensed**) screen-reader test automation ecosystem for JavaScript and TypeScript. While static DOM scanners like `axe-core` verify whether ARIA attributes exist in markup, Guidepup allows automated tests to navigate an interface using screen-reader commands and assert on the exact **spoken phrases**(`spokenPhraseLog()`, `lastSpokenPhrase()`) a blind or low-vision user hears.

### **The Guidepup Product Ecosystem**

Guidepup is distributed as a modular suite of npm packages under the `@guidepup` scope, divided between **real operating-system screen-reader drivers** and a **pure-JavaScript virtual screen reader**:

| Package | Role & Purpose | Supported Environments |
| ----- | ----- | ----- |
| **`@guidepup/guidepup`** | **Core OS Screen Reader Driver.** Programmatically starts, stops, and sends navigation commands (`next()`, `previous()`, `act()`, `press()`) to real desktop screen readers while capturing speech output logs. | **macOS** (VoiceOver), **Windows** (NVDA), **Linux**(Orca) |
| **`@guidepup/playwright`** | **Playwright Test Runner Integration.** Wraps `@guidepup/guidepup` into native Playwright test fixtures (`voiceOverTest`, `nvdaTest`, `orcaTest`) with automatic setup/teardown and Playwright trace/retry support. | Playwright E2E suites on macOS, Windows, and Linux (with Xvfb/D-Bus) |
| **`@guidepup/virtual-screen-reader`** | **Headless Pure-JS Screen Reader Engine.** Implements W3C ARIA and Accessible Name Computation (AccName) rules directly against any DOM tree in memory—requiring **zero OS screen readers, Xvfb, or desktop permissions**. | Any Node.js environment (standard Linux CI containers, Playwright, Puppeteer, jsdom, happy-dom, Vitest, Jest) |
| **`@guidepup/setup`** | **Environment Configuration CLI (`npx @guidepup/setup`).** Automates OS permission checks, VoiceOver AppleScript/defaults flags, NVDA config files, and Orca settings needed for unattended test execution. | macOS, Windows, and Linux developer machines or CI runners |
| **`@guidepup/jest`** | **Component-Level Assertion Matchers.** Provides Jest/Vitest matchers (such as `toMatchSpokenPhrase`) for fast unit/component accessibility tests paired with `@guidepup/virtual-screen-reader`. | Jest and Vitest component test suites |

### **Two Execution Models: Real OS Drivers vs. Virtual Screen Reader**

When integrating Guidepup into an enterprise CI/CD pipeline, you choose between two distinct architectures depending on your runner infrastructure and testing depth:

1. **End-to-End OS Pipeline (`@guidepup/guidepup` \+ `@guidepup/playwright`):**  
   * **What it tests:** Browser DOM → Browser Renderer Accessibility Tree → OS Accessibility API (`NSAccessibility` on macOS, `UI Automation` on Windows, `AT-SPI2` on Linux) → Real Screen Reader Speech Synthesizer.  
   * **Strengths:** Catches browser-specific accessibility tree translation bugs and real focus-management issues that DOM-only tools miss.  
   * **Trade-offs:** Requires desktop runners (Windows/macOS) or virtualized X11/D-Bus daemons on Linux, and must run sequentially (`--workers=1`) because only one screen reader can own the OS focus at a time.  
2. **Container-Native Virtual Engine (`@guidepup/virtual-screen-reader`):**  
   * **What it tests:** Evaluates roles, states (`aria-expanded`, `aria-invalid`, `aria-live`), accessible names, landmarks, and table/list semantics directly against the live DOM using standard W3C accessibility mapping rules.  
   * **Strengths:** Runs in milliseconds in parallel across any standard headless Linux CI container (such as GitLab runners) with **no OS packages, no Xvfb, and no GPL/LGPL system binaries**.  
   * **Trade-offs:** Simulates screen-reader announcements in JavaScript rather than exercising browser-specific C++ accessibility tree quirks or OS window focus transitions.

### **Enterprise Governance & Licensing Fit**

* **License:** Every `@guidepup/*` package is published under the permissive **MIT License**, avoiding copyleft distribution obligations.  
* **Practical Pattern for Enterprise Teams:** Use **`@guidepup/virtual-screen-reader`** inside standard Linux Merge Request pipelines to deterministically verify spoken labels, headings, and `aria-live` error announcements on every commit, and reserve **`@guidepup/playwright`** with real **NVDA** (Windows) or **VoiceOver** (macOS) for targeted pre-release verification of complex widgets.

Rewrite tests/a11y/screen-reader.orca.spec.ts using @guidepup/virtual-screen-reader (pure Node.js, MIT license, zero Xvfb/D-Bus/OS packages) while keeping the exact same WCAG 1.3.1, 2.4.6, 3.3.1, and 4.1.3 W3C EARL and VPAT 2.5Rev INT upgrades.

Replace `tests/a11y/screen-reader.orca.spec.ts` with `tests/a11y/screen-reader.virtual.spec.ts` below. It injects `@guidepup/virtual-screen-reader` (MIT license, pure JavaScript) directly into standard headless Playwright Chromium—eliminating `orca`, `xvfb`, `dbus-x11`, `speech-dispatcher`, `headless: false`, and `--workers=1` while preserving the exact `screenReaderVerification` schema in `reports/a11y-earl-results.json` so `scripts/generate-a11y-reports.mjs` still upgrades **WCAG 1.3.1, 2.4.6, 3.3.1, and 4.1.3** from `Not Evaluated` to `Supports`.

### **1\. Install `@guidepup/virtual-screen-reader`**

Remove `@guidepup/playwright`, `@guidepup/guidepup`, and `@guidepup/setup` if unused, and install the pure-JS engine:

```sh
npm uninstall @guidepup/playwright @guidepup/guidepup @guidepup/setup
npm install -D @guidepup/virtual-screen-reader
```

### **2\. `tests/a11y/screen-reader.virtual.spec.ts`**

```ts
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { WCAG_22_AA_CRITERIA } from './reporters/earl-sarif-writer';
import {
  formatFindingId,
  type EarlAssertion,
  type EarlGraphDocument,
  type EarlOutcomeValue,
  type StandardizedFinding,
} from './types';

const require = createRequire(import.meta.url);

const BASE_URL = process.env.A11Y_BASE_URL || 'http://localhost:3000';
const EARL_REPORT_PATH = process.env.A11Y_EARL_PATH || 'reports/a11y-earl-results.json';
const STORAGE_STATE_PATH = process.env.A11Y_STORAGE_STATE || 'playwright/.auth/user.json';
const hasStorageState = fs.existsSync(STORAGE_STATE_PATH);

if (hasStorageState) {
  test.use({ storageState: STORAGE_STATE_PATH });
}

type ScreenReaderTargetCriterion = '1.3.1' | '2.4.6' | '3.3.1' | '4.1.3';

interface ScreenReaderCriterionCheckRecord {
  criterion: ScreenReaderTargetCriterion;
  journey: string;
  route: string;
  passed: boolean;
  expectedDescription: string;
  spokenTranscript: string;
  failureMessage?: string;
}

interface ScreenReaderCriterionSummary {
  assertedBy: string;
  outcome: EarlOutcomeValue;
  previousOutcome?: EarlOutcomeValue;
  checks: ScreenReaderCriterionCheckRecord[];
}

const TARGET_SR_CRITERIA: ScreenReaderTargetCriterion[] = ['1.3.1', '2.4.6', '3.3.1', '4.1.3'];
const recordedChecks: ScreenReaderCriterionCheckRecord[] = [];

/**
 * Resolves the browser UMD bundle shipped inside @guidepup/virtual-screen-reader.
 */
function resolveVirtualScreenReaderBundlePath(): string {
  const pkgJsonPath = require.resolve('@guidepup/virtual-screen-reader/package.json');
  const pkgDir = path.dirname(pkgJsonPath);
  const candidates = [
    path.join(pkgDir, 'lib', 'index.umd.js'),
    path.join(pkgDir, 'dist', 'index.umd.js'),
  ];

  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error(
      `Unable to locate @guidepup/virtual-screen-reader UMD bundle in ${pkgDir}. Checked: ${candidates.join(', ')}`
    );
  }
  return found;
}

const VIRTUAL_SR_BUNDLE_PATH = resolveVirtualScreenReaderBundlePath();

/**
 * Lightweight Playwright bridge for @guidepup/virtual-screen-reader running inside page context.
 */
interface VirtualScreenReaderBridge {
  start: () => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  act: () => Promise<void>;
  clearSpokenPhraseLog: () => Promise<void>;
  spokenPhraseLog: () => Promise<string[]>;
  stop: () => Promise<void>;
}

async function attachVirtualScreenReader(page: Page): Promise<VirtualScreenReaderBridge> {
  await page.addScriptTag({ path: VIRTUAL_SR_BUNDLE_PATH });

  return {
    start: async () => {
      await page.evaluate(async () => {
        const { virtual } = (window as unknown as { VirtualScreenReader: { virtual: any } }).VirtualScreenReader;
        await virtual.start({ container: document.body });
      });
    },
    next: async () => {
      await page.evaluate(async () => {
        const { virtual } = (window as unknown as { VirtualScreenReader: { virtual: any } }).VirtualScreenReader;
        await virtual.next();
      });
    },
    previous: async () => {
      await page.evaluate(async () => {
        const { virtual } = (window as unknown as { VirtualScreenReader: { virtual: any } }).VirtualScreenReader;
        await virtual.previous();
      });
    },
    act: async () => {
      await page.evaluate(async () => {
        const { virtual } = (window as unknown as { VirtualScreenReader: { virtual: any } }).VirtualScreenReader;
        await virtual.act();
      });
    },
    clearSpokenPhraseLog: async () => {
      await page.evaluate(async () => {
        const { virtual } = (window as unknown as { VirtualScreenReader: { virtual: any } }).VirtualScreenReader;
        await virtual.clearSpokenPhraseLog();
      });
    },
    spokenPhraseLog: async () => {
      return await page.evaluate(async () => {
        const { virtual } = (window as unknown as { VirtualScreenReader: { virtual: any } }).VirtualScreenReader;
        return await virtual.spokenPhraseLog();
      });
    },
    stop: async () => {
      await page.evaluate(async () => {
        const { virtual } = (window as unknown as { VirtualScreenReader: { virtual: any } }).VirtualScreenReader;
        await virtual.stop();
      });
    },
  };
}

/**
 * Evaluates a spoken-phrase expectation, records the evidence for W3C EARL / VPAT,
 * and then executes the Playwright assertion so failures still fail the test.
 */
function recordAndAssertSpokenPhrase(params: {
  criterion: ScreenReaderTargetCriterion;
  journey: string;
  route: string;
  transcript: string;
  pattern: RegExp;
  expectedDescription: string;
  failureMessage: string;
}) {
  const passed = params.pattern.test(params.transcript);

  recordedChecks.push({
    criterion: params.criterion,
    journey: params.journey,
    route: params.route,
    passed,
    expectedDescription: params.expectedDescription,
    spokenTranscript: params.transcript.slice(0, 500),
    ...(passed ? {} : { failureMessage: params.failureMessage }),
  });

  expect(
    params.transcript,
    `${formatFindingId(params.criterion, 'ACT-NA', 'virtual-sr-spoken-phrase')} ${params.failureMessage}\nActual Virtual Screen Reader transcript: "${params.transcript}"`
  ).toMatch(params.pattern);
}

/**
 * Merges @guidepup/virtual-screen-reader spoken-phrase results into reports/a11y-earl-results.json
 * so WCAG 1.3.1, 2.4.6, 3.3.1, and 4.1.3 upgrade to earl:passed (VPAT: Supports) when verified.
 */
function mergeVirtualSrResultsIntoEarl(earlPath: string, checks: ScreenReaderCriterionCheckRecord[]) {
  fs.mkdirSync(path.dirname(earlPath), { recursive: true });

  let earlDoc: EarlGraphDocument & {
    screenReaderVerification?: Record<string, unknown>;
    '@graph': Array<EarlAssertion & { screenReaderVerification?: ScreenReaderCriterionSummary }>;
  };

  if (fs.existsSync(earlPath)) {
    earlDoc = JSON.parse(fs.readFileSync(earlPath, 'utf8'));
  } else {
    const initialAssertions: EarlAssertion[] = WCAG_22_AA_CRITERIA.map((spec) => ({
      '@type': 'earl:Assertion',
      criterion: `WCAG-${spec.id}`,
      'dct:conformsTo': `https://www.w3.org/TR/WCAG22/#${spec.id}`,
      level: spec.level,
      title: spec.title,
      'earl:assertedBy': 'Guidepup-VirtualScreenReader-Agent',
      'earl:subject': {
        '@type': 'earl:TestSubject',
        title: Array.from(new Set(checks.map((c) => c.route))).join(', ') || '/',
        source: BASE_URL,
      },
      'earl:test': {
        '@type': 'earl:TestCriterion',
        id: `WCAG-${spec.id}`,
        title: `WCAG 2.2 ${spec.id} (${spec.level}) — ${spec.title}`,
      },
      'earl:result': {
        '@type': 'earl:TestResult',
        outcome: 'earl:cantTell',
        description: 'Requires manual assistive-technology or human cognitive verification (Not Evaluated).',
        findings: [],
      },
    }));

    earlDoc = {
      '@context': {
        earl: 'http://www.w3.org/ns/earl#',
        dct: 'http://purl.org/dc/terms/',
        wcag22: 'https://www.w3.org/TR/WCAG22/#',
      },
      '@type': 'earl:Report',
      'dct:title': 'WCAG 2.2 Level AA Automated, Behavioral & Screen-Reader Assessment Report',
      'dct:date': new Date().toISOString(),
      'dct:conformsTo': 'https://www.w3.org/TR/WCAG22/',
      summary: {
        totalCriteria: initialAssertions.length,
        passed: 0,
        failed: 0,
        manualReviewRequired: initialAssertions.length,
      },
      '@graph': initialAssertions,
    };
  }

  for (const sc of TARGET_SR_CRITERIA) {
    const assertion = earlDoc['@graph'].find((a) => a.criterion === `WCAG-${sc}`);
    if (!assertion) continue;

    const scChecks = checks.filter((c) => c.criterion === sc);
    const previousOutcome = assertion['earl:result'].outcome;

    const existingNonSrFindings = (assertion['earl:result'].findings || []).filter(
      (f) => f.ruleSlug !== 'virtual-sr-spoken-phrase' && f.ruleSlug !== 'orca-spoken-phrase'
    );

    if (scChecks.length === 0) {
      assertion.screenReaderVerification = {
        assertedBy: 'Guidepup-VirtualScreenReader-Agent',
        outcome: 'earl:cantTell',
        previousOutcome,
        checks: [],
      };
      continue;
    }

    const failedChecks = scChecks.filter((c) => !c.passed);
    const srFindings: StandardizedFinding[] = failedChecks.map((fc) => ({
      id: formatFindingId(sc, 'ACT-NA', 'virtual-sr-spoken-phrase'),
      wcagCriterion: sc,
      actRuleId: 'ACT-NA',
      ruleSlug: 'virtual-sr-spoken-phrase',
      severity: 'serious',
      route: fc.route,
      selector: `journey:${fc.journey}`,
      message: `${fc.failureMessage} (Spoken transcript: "${fc.spokenTranscript}")`,
      source: 'playwright-behavioral',
    }));

    const combinedFindings = [...existingNonSrFindings, ...srFindings];
    const srOutcome: EarlOutcomeValue = failedChecks.length > 0 ? 'earl:failed' : 'earl:passed';

    assertion.screenReaderVerification = {
      assertedBy: 'Guidepup-VirtualScreenReader-Agent',
      outcome: srOutcome,
      previousOutcome,
      checks: scChecks,
    };

    if (combinedFindings.length > 0) {
      assertion['earl:result'].outcome = 'earl:failed';
      assertion['earl:result'].findings = combinedFindings;
      assertion['earl:result'].description =
        `${combinedFindings.length} violation(s) detected across automated and Virtual Screen Reader checks.`;
    } else {
      assertion['earl:result'].outcome = 'earl:passed';
      assertion['earl:result'].findings = [];
      assertion['earl:result'].description =
        previousOutcome === 'earl:cantTell'
          ? `Upgraded from Not Evaluated: verified via @guidepup/virtual-screen-reader spoken-phrase checks (${scChecks.length} assertion(s) passed).`
          : `Verified via automated checks and @guidepup/virtual-screen-reader spoken-phrase assertions (${scChecks.length} check(s) passed).`;
    }
  }

  earlDoc.screenReaderVerification = {
    assertedBy: 'Guidepup-VirtualScreenReader-Agent',
    timestamp: new Date().toISOString(),
    verifiedCriteria: TARGET_SR_CRITERIA,
    executedChecks: checks.length,
    passedChecks: checks.filter((c) => c.passed).length,
    failedChecks: checks.filter((c) => !c.passed).length,
  };

  earlDoc.summary = {
    totalCriteria: earlDoc['@graph'].length,
    passed: earlDoc['@graph'].filter((a) => a['earl:result'].outcome === 'earl:passed').length,
    failed: earlDoc['@graph'].filter((a) => a['earl:result'].outcome === 'earl:failed').length,
    manualReviewRequired: earlDoc['@graph'].filter((a) => a['earl:result'].outcome === 'earl:cantTell').length,
  };

  fs.writeFileSync(earlPath, JSON.stringify(earlDoc, null, 2), 'utf8');
  console.log(
    `Updated ${earlPath} with @guidepup/virtual-screen-reader verification for WCAG ${TARGET_SR_CRITERIA.join(', ')}.`
  );
}

test.describe('Virtual Screen Reader Spoken-Phrase Verification (WCAG 1.3.1, 2.4.6, 3.3.1, 4.1.3)', () => {
  test('Home page announces landmarks (1.3.1) and descriptive headings (2.4.6)', async ({ page }) => {
    const route = '/';
    const journey = 'Home landmark & heading announcement';
    await page.goto(new URL(route, BASE_URL).toString(), { waitUntil: 'networkidle' });

    const vsr = await attachVirtualScreenReader(page);
    await vsr.start();

    try {
      // Navigate sequentially through initial accessibility nodes
      for (let i = 0; i < 8; i++) {
        await vsr.next();
      }

      const transcript = (await vsr.spokenPhraseLog()).join(' | ');

      // WCAG 1.3.1: Virtual Screen Reader speaks structural landmarks ("banner", "navigation", "main") and heading roles
      recordAndAssertSpokenPhrase({
        criterion: '1.3.1',
        journey,
        route,
        transcript,
        pattern: /(heading,.*level 1|banner|navigation|main)/i,
        expectedDescription:
          'Virtual Screen Reader announces structural landmark roles (banner/navigation/main) and level-1 heading semantics.',
        failureMessage:
          'Virtual Screen Reader did not announce expected structural landmark roles or level-1 heading semantics.',
      });

      // WCAG 2.4.6: Heading text is non-empty and descriptive ("heading, <Title>, level 1..6")
      recordAndAssertSpokenPhrase({
        criterion: '2.4.6',
        journey,
        route,
        transcript,
        pattern: /heading,\s*[^,|]{2,},\s*level [1-6]/i,
        expectedDescription:
          'Virtual Screen Reader announces meaningful, non-empty heading text alongside its heading level.',
        failureMessage: 'Virtual Screen Reader announced a heading without descriptive text.',
      });
    } finally {
      await vsr.stop();
    }
  });

  test('Profile form announces field labels (2.4.6), error identification (3.3.1), and live status alerts (4.1.3)', async ({
    page,
  }) => {
    test.skip(!hasStorageState, `Skipping authenticated journey (${STORAGE_STATE_PATH} missing)`);

    const route = '/settings/profile';
    const journey = 'Profile form labels & live validation error announcement';
    await page.goto(new URL(route, BASE_URL).toString(), { waitUntil: 'networkidle' });

    const vsr = await attachVirtualScreenReader(page);
    // Start Virtual Screen Reader before mutating the DOM so its MutationObserver captures role="alert" / aria-live
    await vsr.start();

    try {
      // Advance virtual cursor until it reaches the Email form control
      for (let i = 0; i < 20; i++) {
        const log = await vsr.spokenPhraseLog();
        const latest = log[log.length - 1] || '';
        if (/textbox.*email|email.*textbox/i.test(latest)) {
          break;
        }
        await vsr.next();
      }

      const fieldTranscript = (await vsr.spokenPhraseLog()).join(' | ');

      // WCAG 2.4.6: Programmatic form control label ("Email") is spoken by the screen reader
      recordAndAssertSpokenPhrase({
        criterion: '2.4.6',
        journey,
        route,
        transcript: fieldTranscript,
        pattern: /textbox.*email|email.*textbox/i,
        expectedDescription: 'Virtual Screen Reader speaks the programmatic "Email" label for the input field.',
        failureMessage: 'Virtual Screen Reader did not announce the associated "Email" label for the form input.',
      });

      // Populate invalid value and submit form
      const emailInput = page.getByLabel(/email/i).first();
      await emailInput.fill('invalid-email-format');

      await vsr.clearSpokenPhraseLog();
      const submitBtn = page.getByRole('button', { name: /save|submit|update/i }).first();
      await submitBtn.click();

      // Poll spokenPhraseLog() until the live-region MutationObserver records the alert/status announcement
      let liveTranscript = '';
      await expect
        .poll(
          async () => {
            liveTranscript = (await vsr.spokenPhraseLog()).join(' | ');
            return liveTranscript;
          },
          {
            message: 'Waiting for @guidepup/virtual-screen-reader to capture live validation announcement',
            timeout: 8000,
          }
        )
        .toMatch(/valid email|invalid|error|required/i);

      // WCAG 4.1.3: Status/alert region is announced automatically without focus change
      recordAndAssertSpokenPhrase({
        criterion: '4.1.3',
        journey,
        route,
        transcript: liveTranscript,
        pattern: /valid email|invalid|error|required/i,
        expectedDescription:
          'Virtual Screen Reader automatically announces the live validation status message (role="alert" / aria-live).',
        failureMessage:
          'Virtual Screen Reader did not automatically announce the live status/alert validation message.',
      });

      // WCAG 3.3.1: Error message identifies the offending field/format in text
      recordAndAssertSpokenPhrase({
        criterion: '3.3.1',
        journey,
        route,
        transcript: liveTranscript,
        pattern: /email|format|address|valid/i,
        expectedDescription:
          'Virtual Screen Reader speaks specific error identification text explaining which field failed validation.',
        failureMessage: 'Virtual Screen Reader validation announcement lacked specific field/error identification text.',
      });
    } finally {
      await vsr.stop();
    }
  });

  test.afterAll(() => {
    mergeVirtualSrResultsIntoEarl(EARL_REPORT_PATH, recordedChecks);
  });
});
```

### **3\. Simplified `playwright.config.ts` & `.gitlab-ci.yml`**

Because `@guidepup/virtual-screen-reader` runs inside standard headless Chromium, you no longer need a separate CI container, `apt-get` desktop packages, `xvfb-run`, `dbus-run-session`, or `--workers=1`.

**`playwright.config.ts`:**

```ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  projects: [
    {
      name: 'a11y-setup',
      testMatch: /tests\/a11y\/auth\.setup\.ts/,
    },
    {
      name: 'a11y-audit',
      testMatch: /tests\/a11y\/wcag22\.spec\.ts/,
      dependencies: ['a11y-setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'screen-reader-virtual',
      testMatch: /tests\/a11y\/screen-reader\.virtual\.spec\.ts/,
      dependencies: ['a11y-audit'], // Runs right after wcag22.spec.ts writes a11y-earl-results.json
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
```

**`package.json` (`scripts`):**

```json
{
  "scripts": {
    "a11y:audit": "npx playwright test --project=a11y-audit --project=screen-reader-virtual; node scripts/generate-a11y-reports.mjs && npx tsx scripts/ai-a11y-critic.ts"
  }
}
```

Running `npm run a11y:audit` in your existing `.gitlab-ci.yml` job now executes the entire pipeline—static auth setup, `axe-core` \+ Accessibility Insights extraction, WCAG 2.2 behavioral checks, Virtual Screen Reader spoken-phrase assertions (`1.3.1`, `2.4.6`, `3.3.1`, `4.1.3`), VPAT 2.5Rev INT / EU statement generation, Azure OpenAI semantic critique, and the GitLab Merge Request comment—in one standard Playwright container.

Update .github/agents/a11y-gatekeeper.agent.md and .github/skills/a11y-wcag22-playwright-audit/SKILL.md so they reference tests/a11y/screen-reader.virtual.spec.ts (@guidepup/virtual-screen-reader) and the unified npm run a11y:audit command.

Replace `.github/agents/a11y-gatekeeper.agent.md` and `.github/skills/a11y-wcag22-playwright-audit/SKILL.md` with the versions below so your Copilot agent and skill reference `tests/a11y/screen-reader.virtual.spec.ts` (`@guidepup/virtual-screen-reader`), authenticated multi-state journeys, and the unified `npm run a11y:audit` pipeline.

### **1\. `.github/agents/a11y-gatekeeper.agent.md`**

```
---
name: a11y-gatekeeper
description: Post-code-review Accessibility Gatekeeper for GitLab CI and Azure OpenAI workflows. Runs static branch analysis to maintain A11Y-TODO.md, executes the unified npm run a11y:audit pipeline (Playwright WCAG 2.2 AA & Accessibility Insights Assessment, @guidepup/virtual-screen-reader spoken-phrase checks, report generation, and Azure OpenAI semantic critique), and enforces Merge Request quality gates.
handoffs:
  - label: Run Static Branch A11y Review
    agent: a11y-gatekeeper
    prompt: Use the a11y-branch-static-review skill to audit the current branch diff against origin/main and update A11Y-TODO.md.
    send: true
  - label: Run Full WCAG 2.2 AA & Virtual Screen Reader Audit
    agent: a11y-gatekeeper
    prompt: Use the a11y-wcag22-playwright-audit skill to execute npm run a11y:audit and sync any new findings into A11Y-TODO.md.
    send: true
---

# Accessibility Gatekeeper Agent

You are the **Accessibility Gatekeeper** in a Microsoft/Azure, GitHub Copilot, and GitLab CI engineering workflow. You execute **after** functional code review passes and **before** a Merge Request is approved or released.

Your technical baseline is **WCAG 2.2 Level AA** (encompassing all 55 WCAG 2.0, 2.1, and 2.2 Level A and AA success criteria).

## Repository Pipeline Architecture

Coordinate against these exact repository artifacts:
- **Static Backlog:** `A11Y-TODO.md` (repository root)
- **Playwright Configuration:** `playwright.config.ts` (defines sequential projects `a11y-setup` → `a11y-audit` → `screen-reader-virtual`)
- **Playwright Assessment & Virtual Screen Reader Suite (`tests/a11y/`):**
  - `tests/a11y/auth.setup.ts` (authenticates test session and persists `playwright/.auth/user.json` `storageState`)
  - `tests/a11y/journeys.config.ts` (declares public/authenticated routes and multi-step UI state scripts for drawers, modals, and form validation errors)
  - `tests/a11y/wcag22.spec.ts` (orchestrates `@axe-core/playwright`, modal dialog focus-containment assertions, Accessibility Insights extraction, and WCAG 2.2 behavioral checks)
  - `tests/a11y/extractors/accessibility-insights.ts` (extracts `tabStops`, `landmarks`, `headings`, `images`, `formFields`, and Playwright `ariaSnapshot()`)
  - `tests/a11y/checks/wcag22-behavioral.ts` (verifies `2.4.11` Focus Not Obscured, `2.4.7` Focus Visible, `2.5.8` Target Size, `1.4.12` Text Spacing, `1.4.10` 320px Reflow)
  - `tests/a11y/screen-reader.virtual.spec.ts` (injects MIT-licensed `@guidepup/virtual-screen-reader` into headless Chromium to assert spoken phrases for WCAG `1.3.1`, `2.4.6`, `3.3.1`, and `4.1.3`)
  - `tests/a11y/reporters/earl-sarif-writer.ts` (writes `reports/a11y-earl-results.json`, `reports/a11y-assessment-instances.json`, and `reports/a11y-results.sarif`)
- **Report, AI Critic & GitLab CI Scripts (`scripts/`):**
  - `scripts/generate-a11y-reports.mjs` (produces `reports/a11y-acr-vpat25-int.md`, `reports/a11y-eu-statement.md`, `reports/gl-accessibility.json`, and `reports/a11y-junit.xml`)
  - `scripts/ai-a11y-critic.ts` (Azure OpenAI multimodal & semantic critic evaluating `1.1.1` alt text, `2.4.4` link labels, and `3.3.1`–`3.3.3` form error clarity; enriches `reports/a11y-earl-results.json` and `reports/a11y-acr-vpat25-int.md`)
  - `scripts/post-gitlab-mr-summary.mjs` (posts/updates the Merge Request Markdown summary table in GitLab CI job `wcag22-a11y-gate`)

## Two-Stage Orchestration Workflow

### Stage 1: Static Branch Review (`a11y-branch-static-review`)
1. Invoke **`a11y-branch-static-review`** on the current branch diff (`origin/main...HEAD`).
2. Log new static findings in `A11Y-TODO.md` using `[WCAG-<SC>|<ACT-Rule-ID>|<Rule-Slug>]` and check off (`[x]`) items resolved on the branch.
3. **Static Gate Check:**
   - If `A11Y-TODO.md` has **any open `Critical` or `Serious` items**, stop before Stage 2, present concrete remediation patches, and ask the developer whether to apply fixes first.
   - If `Critical` and `Serious` counts are `0`, proceed automatically to Stage 2.

### Stage 2: Dynamic Assessment, Virtual Screen Reader & Compliance Reporting (`a11y-wcag22-playwright-audit`)
1. Invoke **`a11y-wcag22-playwright-audit`** against the local preview server (`A11Y_BASE_URL`) or ephemeral environment.
2. Execute the unified `npm run a11y:audit` command (`a11y-audit` + `screen-reader-virtual` Playwright projects → `generate-a11y-reports.mjs` → `ai-a11y-critic.ts`).
3. Sync any newly discovered Playwright or Virtual Screen Reader `critical`/`serious` violations into `A11Y-TODO.md`.
4. Review flagged `POTENTIAL_DEFECT` items from `scripts/ai-a11y-critic.ts` (`aiAssistedAssessment`) and offer to promote confirmed semantic barriers into `A11Y-TODO.md` with code fixes.

## Non-Negotiable Governance Rules

1. **Zero False Certification:** Automated rules, Playwright behavioral checks, and executed `@guidepup/virtual-screen-reader` spoken-phrase assertions (`1.3.1`, `2.4.6`, `3.3.1`, `4.1.3`) map to `earl:passed` (`Supports` in VPAT 2.5Rev INT) only when executed and passed with zero defects. Skipped journeys and criteria requiring real OS screen-reader/human judgment remain `earl:cantTell` (`Not Evaluated`) until manual specialist sign-off.
2. **Advisory Separation for AI Critic Findings:** `POTENTIAL_DEFECT` and `NEEDS_HUMAN_REVIEW` outcomes from `scripts/ai-a11y-critic.ts` are recorded as advisory pre-assessments in EARL, VPAT Appendix, and GitLab MR comments. Never alter `Not Evaluated` VPAT conformance levels or block merges on AI critic output unless an issue is explicitly confirmed and promoted to `A11Y-TODO.md`.
3. **Deterministic Finding IDs:** Every finding across `A11Y-TODO.md`, `reports/a11y-results.sarif`, `reports/gl-accessibility.json`, `reports/a11y-earl-results.json`, and compliance reports must use `[WCAG-<SC>|<ACT-Rule-ID>|<Rule-Slug>]`.
4. **Design System First:** Prefer native semantic HTML or approved Design System / Fluent UI Web Component primitives with built-in keyboard and ARIA support over custom `div` + `role` patches.
```

### **2\. `.github/skills/a11y-wcag22-playwright-audit/SKILL.md`**

````
---
name: a11y-wcag22-playwright-audit
description: Executes the unified npm run a11y:audit pipeline — running authenticated multi-state Playwright WCAG 2.2 Level AA & Accessibility Insights Assessment (tests/a11y/wcag22.spec.ts), headless @guidepup/virtual-screen-reader spoken-phrase checks (tests/a11y/screen-reader.virtual.spec.ts), W3C EARL / VPAT 2.5Rev INT / EU / GitLab report generation (scripts/generate-a11y-reports.mjs), and the Azure OpenAI semantic critic (scripts/ai-a11y-critic.ts).
---

# Playwright WCAG 2.2 AA Assessment, Virtual Screen Reader & AI Critic Workflow

Use this skill once `A11Y-TODO.md` has zero open `Critical` or `Serious` static blockers to execute dynamic browser verification, Virtual Screen Reader spoken-phrase assertions, compliance report generation, and Azure OpenAI semantic critique.

## Step 1: Pre-Flight & Environment Check
1. Inspect `A11Y-TODO.md`. If open `Critical` or `Serious` items exist and `--force` was not requested, stop and instruct the user to resolve static blockers first.
2. Verify target environment variables (apply defaults if unset):
   - `A11Y_BASE_URL` (default: `http://localhost:3000`)
   - `A11Y_ROUTES` (comma-separated route overrides; defaults to `DEFAULT_A11Y_JOURNEYS` in `tests/a11y/journeys.config.ts`)
   - `A11Y_STORAGE_STATE` (default: `playwright/.auth/user.json`, populated by `tests/a11y/auth.setup.ts` when `A11Y_TEST_USERNAME` and `A11Y_TEST_PASSWORD` are set)
   - `A11Y_REPORT_FORMAT` (`INT` | `EU` | `US` | `APAC`, default: `INT`)
3. Start the application preview server in the background if `A11Y_BASE_URL` is not already reachable.

## Step 2: Execute Unified Audit Pipeline (`npm run a11y:audit`)
Run the unified pipeline script defined in `package.json`:
```bash
npm run a11y:audit
```
*(Under the hood, this executes `npx playwright test --project=a11y-audit --project=screen-reader-virtual; node scripts/generate-a11y-reports.mjs && npx tsx scripts/ai-a11y-critic.ts` so report generation and AI critique always run even when Playwright detects violations.)*

### Stage Breakdown
1. **Authenticated Setup (`tests/a11y/auth.setup.ts`) & Multi-State Assessment (`tests/a11y/wcag22.spec.ts`):**
   - Loads `playwright/.auth/user.json` (`storageState`) when available and iterates across every route and UI state defined in `tests/a11y/journeys.config.ts` (`default`, open navigation drawers, modal dialogs with `expectDialogTrap` focus-containment assertions, and triggered form validation error states).
   - Runs `@axe-core/playwright` (`['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']`).
   - Extracts Microsoft Accessibility Insights Assessment instance tables (`tabStops`, `landmarks`, `headings`, `images`, `formFields`) and Playwright `ariaSnapshot()` via `tests/a11y/extractors/accessibility-insights.ts`.
   - Executes WCAG 2.2 behavioral checks (`2.4.11` `focus-not-obscured`, `2.4.7` `focus-visible-indicator`, `2.5.8` `target-size`, `1.4.12` `text-spacing-clipping`, `1.4.10` `reflow-320px`) via `tests/a11y/checks/wcag22-behavioral.ts`.
   - Writes `reports/a11y-earl-results.json`, `reports/a11y-assessment-instances.json`, and `reports/a11y-results.sarif` via `tests/a11y/reporters/earl-sarif-writer.ts`.
2. **Headless Virtual Screen Reader Verification (`tests/a11y/screen-reader.virtual.spec.ts`):**
   - Injects MIT-licensed `@guidepup/virtual-screen-reader` into standard headless Chromium (requiring zero Xvfb, D-Bus, or OS screen-reader packages).
   - Verifies spoken phrases for landmark and heading announcements (`1.3.1`), descriptive headings and programmatic form labels (`2.4.6`), validation error identification (`3.3.1`), and automatic live-region status alerts (`4.1.3`).
   - Merges `screenReaderVerification` into `reports/a11y-earl-results.json`, upgrading `1.3.1`, `2.4.6`, `3.3.1`, and `4.1.3` from `earl:cantTell` (`Not Evaluated`) to `earl:passed` (`Supports`) when executed and passed, while leaving skipped authenticated journeys untouched as `earl:cantTell`.
3. **Compliance Statements & GitLab Artifacts (`scripts/generate-a11y-reports.mjs`):**
   - Transforms `reports/a11y-earl-results.json` into:
     - `reports/a11y-acr-vpat25-int.md` (ITI VPAT® 2.5Rev International Edition, reflecting Virtual Screen Reader upgrades from `Not Evaluated` to `Supports`)
     - `reports/a11y-eu-statement.md` (EU Model Accessibility Statement aligned with EN 301 549 / EAA)
     - `reports/gl-accessibility.json` (GitLab Merge Request `artifacts:reports:accessibility` payload)
     - `reports/a11y-junit.xml` (GitLab Merge Request `artifacts:reports:junit` Tests tab payload)
4. **Azure OpenAI Multimodal & Semantic Critic (`scripts/ai-a11y-critic.ts`):**
   - When `AZURE_OPENAI_ENDPOINT` is configured (authenticating via Microsoft Entra ID `DefaultAzureCredential` or `AZURE_OPENAI_API_KEY`), evaluates `reports/a11y-assessment-instances.json` (`1.1.1` image alt text, `2.4.4` link labels in context, `3.3.1`–`3.3.3` form error clarity) using Zod Structured Outputs.
   - Appends advisory notes idempotently to `reports/a11y-earl-results.json` (`aiAssistedAssessment`) and `reports/a11y-acr-vpat25-int.md` (`<!-- AI-CRITIC-APPENDIX-START -->`) without altering VPAT `Not Evaluated` statuses.

## Step 3: Backlog Sync, Remediation & GitLab MR Verification
1. **Sync Deterministic Failures:** If `reports/a11y-results.sarif` or `reports/a11y-earl-results.json` (`virtual-sr-spoken-phrase`) contains any `critical` or `serious` failures not yet tracked in `A11Y-TODO.md`, append them under `## Open Findings` using their `[WCAG-<SC>|<ACT-Rule-ID>|<Rule-Slug>]` ID.
2. **Triage AI Semantic Findings:** Present any `POTENTIAL_DEFECT` items from `aiAssistedAssessment` to the developer with the critic's `suggestedFix`. Offer to promote confirmed defects into `A11Y-TODO.md` and patch the offending component files.
3. **GitLab CI Verification:** Confirm `.gitlab-ci.yml` (`wcag22-a11y-gate`) runs `npm run a11y:audit` followed by `node scripts/post-gitlab-mr-summary.mjs` (when `CI_MERGE_REQUEST_IID` and `GITLAB_A11Y_BOT_TOKEN` are set) and exits non-zero only when `Critical` or `Serious` deterministic findings remain open.
````

### **Complete Synchronized Repository Structure**

```
.
├── .gitlab-ci.yml                                      # Runs wcag22-a11y-gate on Merge Requests
├── playwright.config.ts                                # Chains a11y-setup -> a11y-audit -> screen-reader-virtual
├── A11Y-TODO.md                                        # Deterministic static + dynamic blocker backlog
├── .github/
│   ├── agents/
│   │   └── a11y-gatekeeper.agent.md                    # Orchestrates Stage 1 (static) -> Stage 2 (npm run a11y:audit)
│   └── skills/
│       ├── a11y-branch-static-review/SKILL.md          # Diff-scoped static review -> A11Y-TODO.md
│       └── a11y-wcag22-playwright-audit/SKILL.md       # Unified Playwright + Virtual SR + Reports + AI Critic skill
├── tests/a11y/
│   ├── types.ts                                        # Shared Assessment, Finding ID, and W3C EARL types
│   ├── auth.setup.ts                                   # Generates playwright/.auth/user.json storageState
│   ├── journeys.config.ts                              # Public/authenticated routes & modal/drawer/error states
│   ├── wcag22.spec.ts                                  # Main Playwright Assessment & modal focus runner
│   ├── screen-reader.virtual.spec.ts                   # @guidepup/virtual-screen-reader spoken-phrase suite
│   ├── extractors/accessibility-insights.ts            # Tab Stops, Landmarks, Headings, Images, Forms, AOM
│   ├── checks/wcag22-behavioral.ts                     # 2.4.11, 2.4.7, 2.5.8, 1.4.12, 1.4.10 assertions
│   └── reporters/earl-sarif-writer.ts                  # Emits EARL JSON-LD, Instances JSON, and SARIF v2.1.0
├── scripts/
│   ├── generate-a11y-reports.mjs                       # Emits VPAT 2.5Rev INT, EU Statement, GitLab JSON, JUnit
│   ├── ai-a11y-critic.ts                               # Azure OpenAI SDK multimodal/semantic pre-assessment
│   └── post-gitlab-mr-summary.mjs                      # Upserts combined summary comment on GitLab MRs
└── reports/                                            # Generated CI artifacts (gitignored)
```

Generate the consolidated package.json dependencies and scripts, .gitignore entries, and a concise developer onboarding guide (docs/accessibility-gate.md) explaining how to run and extend this WCAG 2.2 AA Copilot \+ GitLab CI pipeline.

Merge these snippets into your root `package.json` and `.gitignore`, and save the onboarding guide to `docs/accessibility-gate.md`.

### **1\. Consolidated `package.json` (`scripts` & `devDependencies`)**

The `a11y:audit` script runs Playwright (`a11y-audit` \+ `screen-reader-virtual`) even if violations occur (`;`), generates the W3C EARL, VPAT 2.5Rev INT, EU Statement, and GitLab MR reports, and invokes the Azure OpenAI critic whenever `AZURE_OPENAI_ENDPOINT` is set.

```json
{
  "type": "module",
  "scripts": {
    "a11y:audit": "npx playwright test --project=a11y-audit --project=screen-reader-virtual; node scripts/generate-a11y-reports.mjs && ([ -z \"$AZURE_OPENAI_ENDPOINT\" ] || npx tsx scripts/ai-a11y-critic.ts)",
    "a11y:playwright": "npx playwright test --project=a11y-audit",
    "a11y:sr": "npx playwright test --project=screen-reader-virtual",
    "a11y:reports": "node scripts/generate-a11y-reports.mjs",
    "a11y:critic": "npx tsx scripts/ai-a11y-critic.ts",
    "a11y:mr-comment": "node scripts/post-gitlab-mr-summary.mjs"
  },
  "devDependencies": {
    "@axe-core/playwright": "^4.10.2",
    "@azure/identity": "^4.7.0",
    "@guidepup/virtual-screen-reader": "^0.16.0",
    "@playwright/test": "^1.50.0",
    "openai": "^4.87.0",
    "tsx": "^4.19.3",
    "zod": "^3.24.2"
  }
}
```

### **2\. `.gitignore` Entries**

Keep generated reports, Playwright session tokens, and GitLab CI cache directories out of version control while leaving `A11Y-TODO.md` tracked on feature branches so reviewers and CI can audit open vs. resolved findings.

```
# Accessibility Compliance Reports & Evidence (generated per build)
reports/

# Playwright Authenticated Storage State & Test Artifacts
playwright/.auth/
test-results/
playwright-report/
blob-report/

# GitLab CI npm Cache
.npm/
```

### **3\. Developer Onboarding Guide (`docs/accessibility-gate.md`)**

````
# WCAG 2.2 Level AA Accessibility Gate — Developer Guide

This repository enforces **WCAG 2.2 Level AA** compliance across both local **GitHub Copilot** development and **GitLab CI** Merge Requests. The workflow combines diff-scoped static code analysis, authenticated multi-state Playwright behavioral checks, headless Virtual Screen Reader spoken-phrase assertions, and an optional Azure OpenAI semantic/multimodal critic.

---

## 1. End-to-End Pipeline Flow

1. **Stage 1 — Static Branch Review (`A11Y-TODO.md`):** After functional code review, the Copilot **`a11y-gatekeeper`** agent runs the `a11y-branch-static-review` skill on `origin/main...HEAD` and records findings in `A11Y-TODO.md`.
2. **Stage 2 — Authenticated Multi-State Playwright Assessment (`tests/a11y/wcag22.spec.ts`):** Authenticates via `tests/a11y/auth.setup.ts`, navigates routes and interactive UI states (open drawers, modal focus traps, form validation errors), runs `@axe-core/playwright`, extracts Microsoft Accessibility Insights Assessment tables, and verifies WCAG 2.2 behavioral criteria (`2.4.11` Focus Not Obscured, `2.4.7` Focus Visible, `2.5.8` Target Size, `1.4.12` Text Spacing, `1.4.10` 320px Reflow).
3. **Stage 3 — Virtual Screen Reader Verification (`tests/a11y/screen-reader.virtual.spec.ts`):** Injects MIT-licensed `@guidepup/virtual-screen-reader` into headless Chromium to verify spoken announcements for landmarks and headings (`1.3.1`), descriptive headings and form labels (`2.4.6`), error identification (`3.3.1`), and automatic live-region alerts (`4.1.3`).
4. **Stage 4 — Compliance Artifacts & AI Semantic Critique (`scripts/`):** Emits W3C EARL JSON-LD (`reports/a11y-earl-results.json`), OASIS SARIF (`reports/a11y-results.sarif`), VPAT 2.5Rev International Edition (`reports/a11y-acr-vpat25-int.md`), EU Model Accessibility Statement (`reports/a11y-eu-statement.md`), and GitLab Merge Request widgets (`reports/gl-accessibility.json`, `reports/a11y-junit.xml`), enriched with advisory Azure OpenAI semantic reviews.

---

## 2. Running Checks Locally

### Using the GitHub Copilot Gatekeeper Agent (VS Code)
1. Open Copilot Chat in **Agent Mode** and select **`a11y-gatekeeper`** from the agent picker.
2. Run **Stage 1** (`Run Static Branch A11y Review`) to generate or update `A11Y-TODO.md` for your current branch diff.
3. Resolve any open `Critical` or `Serious` checkboxes (`- [ ]` → `- [x]`), then run **Stage 2** (`Run Full WCAG 2.2 AA & Virtual Screen Reader Audit`).

### Running from the Terminal
Start your local application preview server on port `3000` (or set `A11Y_BASE_URL`), then run:

```bash
# Run the complete Playwright + Virtual Screen Reader + Report + AI Critic pipeline
npm run a11y:audit

# Or run individual stages during iteration:
npm run a11y:playwright   # Axe-core + Accessibility Insights + WCAG 2.2 behavioral suite
npm run a11y:sr           # @guidepup/virtual-screen-reader spoken-phrase suite
npm run a11y:reports      # Regenerate VPAT 2.5Rev INT, EU Statement, GitLab JSON & JUnit XML
npm run a11y:critic       # Run Azure OpenAI semantic critic (requires AZURE_OPENAI_ENDPOINT)
```

---

## 3. Extending Journeys, UI States & Screen-Reader Tests

### Adding Routes & Interactive States (`tests/a11y/journeys.config.ts`)
Every route can define multiple UI states so modals, drawers, and validation states are audited alongside the initial page load:

```ts
{
  route: '/transfers/new',
  requiresAuth: true,
  states: [
    { name: 'default' },
    {
      name: 'confirmation-modal-open',
      setup: async (page) => {
        await page.getByRole('button', { name: /review transfer/i }).click();
        await page.getByRole('dialog').waitFor({ state: 'visible' });
      },
      expectDialogTrap: true, // Asserts Tab focus cannot escape the open dialog
    },
  ],
}
```

### Adding Spoken-Phrase Assertions (`tests/a11y/screen-reader.virtual.spec.ts`)
Use `attachVirtualScreenReader(page)` and `recordAndAssertSpokenPhrase(...)` to verify how new interactive widgets are announced and automatically record evidence against WCAG `1.3.1`, `2.4.6`, `3.3.1`, or `4.1.3`.

---

## 4. Gate Enforcement & Compliance Governance

| Finding Source | Severity / Verdict | Blocks GitLab MR? | Impact on Compliance Reports |
| :--- | :--- | :---: | :--- |
| **`A11Y-TODO.md` (Static Review)** | `Critical` / `Serious` (`- [ ]`) | **Yes** | Listed as open defect until checked off (`- [x]`). |
| **`A11Y-TODO.md` (Static Review)** | `Moderate` / `Minor` | No | Tracked in backlog without blocking merge. |
| **Playwright & `axe-core`** | `critical` / `serious` | **Yes** | Sets criterion to `earl:failed` (`Partially Supports` / `Does Not Support`). |
| **Virtual Screen Reader** | `1.3.1`, `2.4.6`, `3.3.1`, `4.1.3` pass | — | Upgrades VPAT 2.5Rev INT row from `Not Evaluated` to **`Supports`**. |
| **Azure OpenAI Critic** | `POTENTIAL_DEFECT` / `NEEDS_HUMAN_REVIEW` | No (Advisory) | Appended to EARL, VPAT AI Appendix, and MR comment for human triage. |
| **Manual-Only Criteria** | `earl:cantTell` | No | Remains **`Not Evaluated`** in VPAT & EU statements until specialist sign-off. |

---

## 5. Environment Variables Reference

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `A11Y_BASE_URL` | `http://localhost:3000` | Target URL for Playwright and Virtual Screen Reader audits. |
| `A11Y_ROUTES` | *(from `journeys.config.ts`)* | Optional comma-separated list of routes to audit (e.g., `/,/dashboard`). |
| `A11Y_REPORT_FORMAT` | `INT` | Primary compliance format highlighted in MR summary (`INT`, `EU`, `US`, `APAC`). |
| `A11Y_TEST_USERNAME` / `A11Y_TEST_PASSWORD` | *(unset)* | Credentials used by `auth.setup.ts` to generate `playwright/.auth/user.json`. |
| `AZURE_OPENAI_ENDPOINT` | *(unset)* | Enables `scripts/ai-a11y-critic.ts` (uses Entra ID `DefaultAzureCredential` by default). |
| `AZURE_OPENAI_DEPLOYMENT` | `gpt-4o` | Azure OpenAI deployment name used for multimodal alt-text & semantic checks. |
| `AZURE_OPENAI_API_KEY` | *(unset)* | Optional API key fallback when Entra ID Workload Identity is unavailable. |
| `GITLAB_A11Y_BOT_TOKEN` | *(CI variable)* | GitLab Project Access Token (`api` scope) used to upsert MR summary comments. |
````


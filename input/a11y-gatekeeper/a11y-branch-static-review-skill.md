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
export interface PlaywrightScriptConfig {
  targetUrl: string;
  routes: string[];
  maxTabStops: number;
  authPause: boolean;
}

/**
 * Generates a self-contained Node.js Playwright script (clearcheck-browser-audit.mjs)
 * that runs locally against public, localhost, VPN, or SSO-protected apps and emits
 * clearcheck-browser-report.json for direct import back into Clearcheck.
 */
export function generatePlaywrightRunnerScript(config: PlaywrightScriptConfig): string {
  const safeUrl = config.targetUrl.trim() || 'http://localhost:3000';
  const routes = config.routes
    .map((r) => r.trim())
    .filter(Boolean);
  const effectiveRoutes = routes.length > 0 ? routes : ['/'];
  const maxTabs = Math.max(5, Math.min(120, Math.round(config.maxTabStops || 40)));

  return `// Clearcheck Local Playwright Accessibility Runner
// Usage:
//   1. npm install -D playwright @axe-core/playwright
//   2. npx playwright install chromium
//   3. node clearcheck-browser-audit.mjs
//   4. Import the generated "clearcheck-browser-report.json" into Clearcheck -> Import JSON Report.

import fs from 'node:fs';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const BASE_URL = process.env.CLEARCHECK_BASE_URL || ${JSON.stringify(safeUrl)};
const ROUTES = ${JSON.stringify(effectiveRoutes)};
const MAX_TAB_STOPS = ${maxTabs};
const WAIT_FOR_LOGIN = ${config.authPause ? 'true' : 'false'};
const OUTPUT_FILE = 'clearcheck-browser-report.json';

function formatFindingId(wcag, actRuleId, slug) {
  return \`[\${wcag ? \`WCAG-\${wcag}\` : 'BEST-PRACTICE'}|\${actRuleId || 'ACT-NA'}|\${slug}]\`;
}

function extractWcagSc(tags = []) {
  for (const tag of tags) {
    const match = /^wcag(\\d)(\\d)(\\d+)$/i.exec(tag);
    if (match) return \`\${match[1]}.\${match[2]}.\${match[3]}\`;
  }
  return null;
}

function extractActId(tags = []) {
  const found = tags.find((t) => t.startsWith('ACT-'));
  return found ? found.replace(/^ACT-/, '') : 'ACT-NA';
}

async function auditRoute(page, fullUrl) {
  await page.goto(fullUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(350);

  const findings = [];
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
    .analyze();

  for (const v of axe.violations) {
    const sc = extractWcagSc(v.tags);
    const actId = extractActId(v.tags);
    for (const node of v.nodes.slice(0, 15)) {
      findings.push({
        id: formatFindingId(sc, actId, v.id),
        wcagCriterion: sc,
        actRuleId: actId,
        ruleSlug: v.id,
        pillar: 'accessibility',
        severity: v.impact || 'moderate',
        title: v.help,
        description: v.description,
        selector: node.target.map(String).join(' ') || v.id,
        snippet: (node.html || '').slice(0, 280),
        remediation: (node.failureSummary || v.help).replace(/^Fix any of the following:\\s*/i, ''),
        source: 'axe-playwright'
      });
    }
  }

  let ariaSnapshot = '';
  try {
    ariaSnapshot = (await page.locator('body').ariaSnapshot()).slice(0, 16000);
  } catch {
    ariaSnapshot = '';
  }

  // Real keyboard Tab stop walk (WCAG 2.4.1, 2.4.7, 2.4.11, 2.1.2)
  const tabStops = [];
  const visited = new Set();
  let lastSelector = '';
  let sameCount = 0;
  let trapSelector = null;

  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    window.scrollTo(0, 0);
  });

  for (let step = 1; step <= MAX_TAB_STOPS; step++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el === document.documentElement) return null;
      const getSel = (n) => {
        if (n.id) return '#' + CSS.escape(n.id);
        const parts = [];
        let cur = n;
        while (cur && cur.tagName.toLowerCase() !== 'html' && parts.length < 5) {
          let part = cur.tagName.toLowerCase();
          if (cur.parentElement) {
            const sibs = Array.from(cur.parentElement.children).filter((c) => c.tagName === cur.tagName);
            if (sibs.length > 1) part += \`:nth-of-type(\${sibs.indexOf(cur) + 1})\`;
          }
          parts.unshift(part);
          cur = cur.parentElement;
        }
        return parts.join(' > ');
      };

      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      const outlineW = parseFloat(style.outlineWidth) || 0;
      const hasVisibleFocusIndicator =
        (style.outlineStyle !== 'none' && outlineW >= 1 && style.outlineColor !== 'rgba(0, 0, 0, 0)') ||
        (style.boxShadow !== 'none' && style.boxShadow.trim().length > 0) ||
        parseFloat(style.borderWidth) >= 2;

      let obscuredPercentage = 0;
      let obscuredBySelector = null;
      if (rect.width > 0 && rect.height > 0) {
        const pts = [
          [rect.left + rect.width * 0.5, rect.top + rect.height * 0.5],
          [rect.left + 2, rect.top + 2],
          [rect.right - 2, rect.top + 2],
          [rect.left + 2, rect.bottom - 2],
          [rect.right - 2, rect.bottom - 2]
        ];
        let covered = 0;
        for (const [px, py] of pts) {
          if (px < 0 || py < 0 || px > window.innerWidth || py > window.innerHeight) continue;
          const topEl = document.elementFromPoint(px, py);
          if (topEl && topEl !== el && !el.contains(topEl) && !topEl.contains(el)) {
            let w = topEl;
            while (w && w !== document.body) {
              const pos = window.getComputedStyle(w).position;
              if (pos === 'fixed' || pos === 'sticky') {
                covered++;
                obscuredBySelector = getSel(w);
                break;
              }
              w = w.parentElement;
            }
          }
        }
        obscuredPercentage = Math.round((covered / pts.length) * 100);
      }

      const accessibleName = (
        el.getAttribute('aria-label') ||
        el.getAttribute('placeholder') ||
        el.textContent ||
        ''
      ).replace(/\\s+/g, ' ').trim().slice(0, 120);

      return {
        selector: getSel(el),
        tagName: el.tagName.toLowerCase(),
        role: el.getAttribute('role') || el.tagName.toLowerCase(),
        accessibleName,
        tabIndex: el.tabIndex,
        boundingBox: {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        },
        hasVisibleFocusIndicator,
        obscuredPercentage,
        obscuredBySelector
      };
    });

    if (!info) break;
    if (info.selector === lastSelector) {
      sameCount++;
      if (sameCount >= 3) {
        trapSelector = info.selector;
        findings.push({
          id: formatFindingId('2.1.2', 'ACT-NA', 'keyboard-trap'),
          wcagCriterion: '2.1.2',
          actRuleId: 'ACT-NA',
          ruleSlug: 'keyboard-trap',
          pillar: 'accessibility',
          severity: 'critical',
          title: 'Keyboard focus trap detected',
          description: \`Focus remained stuck on \${info.selector} after repeated Tab presses.\`,
          selector: info.selector,
          snippet: info.accessibleName || info.tagName,
          remediation: 'Allow Tab, Shift+Tab, or Escape to exit the component cleanly.',
          source: 'playwright-behavioral'
        });
        break;
      }
    } else {
      sameCount = 0;
    }
    if (tabStops.length > 0 && info.selector === tabStops[0].selector && visited.size > 1) break;
    visited.add(info.selector);
    lastSelector = info.selector;
    tabStops.push({ step, ...info });
  }

  const obscuredStops = tabStops.filter((s) => s.obscuredPercentage === 100);
  const missingFocusStops = tabStops.filter((s) => !s.hasVisibleFocusIndicator);
  for (const s of obscuredStops) {
    findings.push({
      id: formatFindingId('2.4.11', 'ACT-NA', 'focus-not-obscured'),
      wcagCriterion: '2.4.11',
      actRuleId: 'ACT-NA',
      ruleSlug: 'focus-not-obscured',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Focused element completely obscured by sticky/fixed overlay',
      description: \`"\${s.accessibleName || s.tagName}" is covered by \${s.obscuredBySelector || 'a sticky overlay'}.\`,
      selector: s.selector,
      snippet: s.accessibleName || s.selector,
      remediation: 'Add scroll-padding-top/scroll-margin-top or adjust sticky overlays.',
      source: 'playwright-behavioral'
    });
  }
  for (const s of missingFocusStops) {
    findings.push({
      id: formatFindingId('2.4.7', 'ACT-NA', 'focus-visible-indicator'),
      wcagCriterion: '2.4.7',
      actRuleId: 'ACT-NA',
      ruleSlug: 'focus-visible-indicator',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Focused control lacks visible focus indicator',
      description: \`"\${s.accessibleName || s.tagName}" has no visible outline, box-shadow, or thick border on focus.\`,
      selector: s.selector,
      snippet: s.accessibleName || s.selector,
      remediation: 'Define a high-contrast :focus-visible outline.',
      source: 'playwright-behavioral'
    });
  }

  // Target size check (WCAG 2.5.8)
  const smallTargets = await page.evaluate(() => {
    const sel = 'a[href], button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [role="button"], [role="link"]';
    const els = Array.from(document.querySelectorAll(sel)).filter((el) => {
      const st = window.getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    });
    const out = [];
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      const r = el.getBoundingClientRect();
      if (r.width >= 23.5 && r.height >= 23.5) continue;
      if (window.getComputedStyle(el).display === 'inline' && el.closest('p, li, td, dd, blockquote')) continue;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const intersects = els.some((otherEl, j) => {
        if (i === j) return false;
        const o = otherEl.getBoundingClientRect();
        const dx = cx - Math.max(o.left, Math.min(cx, o.right));
        const dy = cy - Math.max(o.top, Math.min(cy, o.bottom));
        return dx * dx + dy * dy < 144;
      });
      if (intersects) {
        out.push({
          selector: el.id ? '#' + CSS.escape(el.id) : el.tagName.toLowerCase(),
          width: Math.round(r.width),
          height: Math.round(r.height),
          name: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 60)
        });
      }
    }
    return out.slice(0, 12);
  });

  for (const t of smallTargets) {
    findings.push({
      id: formatFindingId('2.5.8', 'ACT-NA', 'target-size'),
      wcagCriterion: '2.5.8',
      actRuleId: 'ACT-NA',
      ruleSlug: 'target-size',
      pillar: 'accessibility',
      severity: 'serious',
      title: \`Interactive target smaller than 24×24px (\${t.width}×\${t.height}px)\`,
      description: \`"\${t.name}" is below 24×24px without spacing clearance.\`,
      selector: t.selector,
      snippet: \`\${t.width}×\${t.height}px — \${t.name}\`,
      remediation: 'Increase control size or padding to at least 24×24px.',
      source: 'playwright-behavioral'
    });
  }

  // Text spacing clipping (WCAG 1.4.12)
  const spacingTag = await page.addStyleTag({
    content: '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }'
  });
  const clipped = await page.evaluate(() => {
    const out = [];
    for (const el of Array.from(document.querySelectorAll('div, span, p, a, button, label, h1, h2, h3, li'))) {
      const st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || !(el.textContent || '').trim()) continue;
      if (
        ((st.overflowX === 'hidden' || st.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 4) ||
        ((st.overflowY === 'hidden' || st.overflowY === 'clip') && el.scrollHeight > el.clientHeight + 4)
      ) {
        out.push({ selector: el.id ? '#' + CSS.escape(el.id) : el.tagName.toLowerCase(), text: el.textContent.trim().slice(0, 60) });
      }
    }
    return out.slice(0, 10);
  });
  await spacingTag.evaluate((n) => n.remove());
  for (const c of clipped) {
    findings.push({
      id: formatFindingId('1.4.12', 'ACT-NA', 'text-spacing-clipping'),
      wcagCriterion: '1.4.12',
      actRuleId: 'ACT-NA',
      ruleSlug: 'text-spacing-clipping',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Text clipped under WCAG 1.4.12 spacing overrides',
      description: \`Text clipped inside \${c.selector}: "\${c.text}"\`,
      selector: c.selector,
      snippet: c.text,
      remediation: 'Use flexible min-height and wrapping instead of fixed height with overflow: hidden.',
      source: 'playwright-behavioral'
    });
  }

  // Reflow check at 320x568 (WCAG 1.4.10) & 640x568 (200% zoom proxy)
  const original = page.viewportSize() || { width: 1280, height: 720 };
  await page.setViewportSize({ width: 320, height: 568 });
  const reflowOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  if (reflowOverflow) {
    findings.push({
      id: formatFindingId('1.4.10', 'ACT-NA', 'reflow-320px'),
      wcagCriterion: '1.4.10',
      actRuleId: 'ACT-NA',
      ruleSlug: 'reflow-320px',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Horizontal scrolling required at 320px reflow width',
      description: 'Document overflows horizontally at 320×568 CSS viewport.',
      selector: 'html',
      snippet: 'scrollWidth > 320px',
      remediation: 'Ensure responsive layout wraps cleanly without horizontal scrolling at 320px width.',
      source: 'playwright-behavioral'
    });
  }
  await page.setViewportSize({ width: 640, height: 568 });
  const zoomOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  await page.setViewportSize(original);

  const firstStop = tabStops[0];
  const firstIsSkip = Boolean(firstStop && firstStop.tagName === 'a' && /skip|main content|jump/i.test(firstStop.accessibleName));
  const behavioralChecks = {
    'kb-skip-link': { id: 'kb-skip-link', wcag: '2.4.1', label: 'First Tab stop is a skip-to-content link', status: firstIsSkip ? 'pass' : 'fail', summary: firstIsSkip ? \`First Tab focused "\${firstStop.accessibleName}".\` : 'Skip link not reached as first Tab stop.' },
    'kb-focus-visible': { id: 'kb-focus-visible', wcag: '2.4.7', label: 'Visible focus indicator across Tab stops', status: tabStops.length === 0 ? 'na' : missingFocusStops.length === 0 ? 'pass' : 'fail', summary: \`\${missingFocusStops.length} of \${tabStops.length} Tab stops lacked a visible focus ring.\` },
    'kb-focus-obscured': { id: 'kb-focus-obscured', wcag: '2.4.11', label: 'Focused elements not fully covered by sticky overlays', status: tabStops.length === 0 ? 'na' : obscuredStops.length === 0 ? 'pass' : 'fail', summary: \`\${obscuredStops.length} Tab stop(s) completely obscured by sticky/fixed elements.\` },
    'kb-no-trap': { id: 'kb-no-trap', wcag: '2.1.2', label: 'No keyboard focus traps during Tab traversal', status: trapSelector ? 'fail' : 'pass', summary: trapSelector ? \`Trapped on \${trapSelector}.\` : \`Stepped cleanly across \${tabStops.length} Tab stops.\` },
    'kb-reflow-320': { id: 'kb-reflow-320', wcag: '1.4.10', label: '320px CSS viewport reflow check', status: reflowOverflow ? 'fail' : 'pass', summary: reflowOverflow ? 'Horizontal overflow at 320px.' : 'No horizontal overflow at 320×568 CSS px.' },
    'kb-zoom-200': { id: 'kb-zoom-200', wcag: '1.4.4', label: '200% zoom viewport width check (640px)', status: zoomOverflow ? 'fail' : 'pass', summary: zoomOverflow ? 'Horizontal overflow at 640px width.' : 'No horizontal overflow at 640×568 CSS px.' },
    'kb-text-spacing': { id: 'kb-text-spacing', wcag: '1.4.12', label: 'W3C text spacing override clipping check', status: clipped.length === 0 ? 'pass' : 'fail', summary: clipped.length === 0 ? 'No clipping under text spacing overrides.' : \`\${clipped.length} container(s) clipped text.\` },
    'kb-target-size': { id: 'kb-target-size', wcag: '2.5.8', label: 'Interactive pointer target size (≥24×24px)', status: smallTargets.length === 0 ? 'pass' : 'fail', summary: smallTargets.length === 0 ? 'All checked targets met 24×24px or spacing clearance.' : \`\${smallTargets.length} target(s) failed size/spacing check.\` }
  };

  const failedSc = new Set(findings.map((f) => f.wcagCriterion).filter(Boolean));
  const passedSc = new Set();
  for (const p of axe.passes) {
    const sc = extractWcagSc(p.tags);
    if (sc && !failedSc.has(sc)) passedSc.add(sc);
  }
  for (const b of Object.values(behavioralChecks)) {
    if (b.status === 'pass' && b.wcag !== '1.4.4' && !failedSc.has(b.wcag)) passedSc.add(b.wcag);
  }

  return {
    title: await page.title(),
    lang: await page.evaluate(() => document.documentElement.getAttribute('lang')),
    findings,
    tabStops,
    ariaSnapshot,
    behavioralChecks,
    passedCriteria: Array.from(passedSc),
    automatedChecksRun: axe.violations.length + axe.passes.length + axe.incomplete.length + Object.keys(behavioralChecks).length
  };
}

async function main() {
  const browser = await chromium.launch({ headless: !WAIT_FOR_LOGIN });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();

  if (WAIT_FOR_LOGIN) {
    console.log('Opening browser for manual login. Sign in, then press Enter in this terminal...');
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await new Promise((resolve) => process.stdin.once('data', resolve));
  }

  const primaryUrl = new URL(ROUTES[0], BASE_URL).toString();
  console.log(\`Auditing \${primaryUrl} ...\`);
  const first = await auditRoute(page, primaryUrl);

  const report = {
    format: 'clearcheck-playwright-v1',
    targetUrl: primaryUrl,
    targetLabel: \`\${new URL(primaryUrl).hostname} (Local Playwright)\`,
    scannedAt: new Date().toISOString(),
    browserEngine: 'Playwright Chromium + axe-core',
    title: first.title,
    lang: first.lang,
    automatedChecksRun: first.automatedChecksRun,
    findings: first.findings,
    tabStops: first.tabStops,
    ariaSnapshot: first.ariaSnapshot,
    behavioralChecks: first.behavioralChecks,
    passedCriteria: first.passedCriteria,
    inapplicableCriteria: []
  };

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(report, null, 2), 'utf8');
  console.log(\`Saved \${OUTPUT_FILE} (\${report.findings.length} findings, \${report.tabStops.length} tab stops).\`);

  await context.close();
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
`;
}

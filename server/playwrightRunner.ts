import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import type {
  AuditFinding,
  BehavioralCheckResult,
  ChecklistOutcome,
  FormControlInstance,
  HeaderCheckItem,
  HeadingInstance,
  ImageInstance,
  KeyboardCheckRecord,
  LandmarkInstance,
  LinkInstance,
  PageInventory,
  ScanMetadata,
  Severity,
  TabStopInstance
} from '../src/types/audit.js';
import { assertPublicUrl } from './safeFetch.js';

const MAX_NAV_TIMEOUT_MS = 25_000;
const DEFAULT_MAX_TAB_STOPS = 40;
const HARD_MAX_TAB_STOPS = 80;

let activeScanInFlight = false;

function findChromiumExecutable(): string | null {
  const candidates: string[] = [
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell'
  ];

  // Dynamically scan PLAYWRIGHT_BROWSERS_PATH if configured
  const browserRoot = process.env.PLAYWRIGHT_BROWSERS_PATH || '/ms-playwright';
  try {
    if (fs.existsSync(browserRoot)) {
      const entries = fs.readdirSync(browserRoot);
      for (const entry of entries) {
        if (entry.startsWith('chromium_headless_shell-')) {
          candidates.push(
            path.join(browserRoot, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell')
          );
        } else if (entry.startsWith('chromium-')) {
          candidates.push(path.join(browserRoot, entry, 'chrome-linux', 'chrome'));
          candidates.push(path.join(browserRoot, entry, 'chrome-linux64', 'chrome'));
        }
      }
    }
  } catch {
    // ignore fs read errors
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function getPlaywrightAvailability(): {
  available: boolean;
  engineLabel: string;
} {
  const exe = findChromiumExecutable();
  return {
    available: Boolean(exe),
    engineLabel: exe ? 'Headless Chromium (Playwright + axe-core)' : 'Browser binary unavailable'
  };
}

function formatFindingId(wcag: string | null, actRuleId: string, ruleSlug: string): string {
  const prefix = wcag ? `WCAG-${wcag}` : 'BEST-PRACTICE';
  return `[${prefix}|${actRuleId || 'ACT-NA'}|${ruleSlug}]`;
}

function extractWcagScFromAxeTags(tags: string[]): string | null {
  for (const tag of tags) {
    const match = /^wcag(\d)(\d)(\d+)$/i.exec(tag);
    if (match) {
      return `${match[1]}.${match[2]}.${match[3]}`;
    }
  }
  return null;
}

function extractActRuleFromAxeTags(tags: string[]): string {
  const actTag = tags.find((t) => t.startsWith('ACT-'));
  return actTag ? actTag.replace(/^ACT-/, '') : 'ACT-NA';
}

function mapSeverity(impact: string | null | undefined): Severity {
  if (impact === 'critical') return 'critical';
  if (impact === 'serious') return 'serious';
  if (impact === 'minor') return 'minor';
  return 'moderate';
}

function buildHeaderChecks(headers: Record<string, string>): HeaderCheckItem[] {
  const definitions: Array<{
    name: string;
    pillar: HeaderCheckItem['pillar'];
    recommendation: string;
  }> = [
    {
      name: 'strict-transport-security',
      pillar: 'security',
      recommendation: 'Enable HSTS (e.g., max-age=31536000; includeSubDomains) to enforce HTTPS.'
    },
    {
      name: 'content-security-policy',
      pillar: 'security',
      recommendation: 'Add a Content-Security-Policy header to limit XSS and unauthorized script execution.'
    },
    {
      name: 'x-content-type-options',
      pillar: 'security',
      recommendation: 'Set X-Content-Type-Options: nosniff to prevent MIME-type sniffing.'
    },
    {
      name: 'referrer-policy',
      pillar: 'security',
      recommendation: 'Set Referrer-Policy (e.g., strict-origin-when-cross-origin) to limit referrer leakage.'
    },
    {
      name: 'cache-control',
      pillar: 'performance',
      recommendation: 'Provide explicit Cache-Control directives for predictable caching behavior.'
    }
  ];

  return definitions.map((def) => {
    const value = headers[def.name] ?? null;
    return {
      name: def.name,
      value,
      status: value ? 'present' : 'missing',
      pillar: def.pillar,
      recommendation: def.recommendation
    };
  });
}

export interface PlaywrightScanPayload {
  meta: ScanMetadata;
  findings: AuditFinding[];
  inventory: PageInventory;
  passedCriteria: string[];
  inapplicableCriteria: string[];
  criteriaNotes: Record<string, string>;
  behavioralChecks: Record<string, BehavioralCheckResult>;
  keyboardChecks: Record<string, KeyboardCheckRecord>;
  checklistOutcomes: Record<string, ChecklistOutcome>;
  checklistNotes: Record<string, string>;
  checklistSources: Record<string, 'playwright' | 'manual'>;
}

async function runChecksOnLoadedPage(
  page: Page,
  targetUrl: string,
  targetLabel: string,
  sourceType: ScanMetadata['sourceType'],
  maxTabSteps: number,
  httpMeta: {
    httpStatus?: number;
    responseTimeMs: number;
    htmlSizeBytes?: number;
    headers?: Record<string, string>;
    redirectChain?: string[];
  }
): Promise<PlaywrightScanPayload> {
  const findings: AuditFinding[] = [];
  const rawHeaders = httpMeta.headers || {};
  const headerChecks = Object.keys(rawHeaders).length > 0 ? buildHeaderChecks(rawHeaders) : [];

  // 1. Run axe-core scoped explicitly to WCAG 2.0, 2.1, 2.2 Level A & AA
  const axeResults = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
    .analyze();

  for (const violation of axeResults.violations) {
    const sc = extractWcagScFromAxeTags(violation.tags);
    const actId = extractActRuleFromAxeTags(violation.tags);
    const severity = mapSeverity(violation.impact);
    const nodes = violation.nodes.slice(0, 12);

    for (const node of nodes) {
      const selector = node.target.map(String).join(' ') || violation.id;
      findings.push({
        id: formatFindingId(sc, actId, violation.id),
        wcagCriterion: sc,
        actRuleId: actId,
        ruleSlug: violation.id,
        pillar: 'accessibility',
        severity,
        title: violation.help,
        description: violation.description,
        selector,
        snippet: (node.html || selector).slice(0, 280),
        remediation: (node.failureSummary || violation.help).replace(/^Fix any of the following:\s*/i, ''),
        source: 'axe-playwright'
      });
    }
  }

  // Track axe-core verified pass / inapplicable criteria conservatively.
  // Never let a single axe rule passing/not-matching falsely certify qualitative or
  // JS-dependent criteria (e.g., 1.4.1 link-in-text-block ≠ all color use, or
  // meta-refresh/marquee/valid-lang not matching ≠ no timers/animations/foreign phrases).
  const NEVER_AUTO_PASS_FROM_AXE = new Set(['1.4.1']);
  const NEVER_AUTO_NA_FROM_AXE = new Set([
    '2.1.1',
    '2.2.1',
    '2.2.2',
    '3.1.2',
    // Owned explicitly by Playwright applicabilityProbe below
    '1.2.1',
    '1.2.2',
    '1.2.3',
    '1.2.4',
    '1.2.5',
    '1.3.5',
    '1.4.2',
    '2.5.3',
    '2.5.7',
    '3.3.1',
    '3.3.2',
    '3.3.3',
    '3.3.4',
    '3.3.7',
    '3.3.8'
  ]);

  const failedScSet = new Set(
    findings.map((f) => f.wcagCriterion).filter((sc): sc is string => Boolean(sc))
  );
  const axePassedSc = new Set<string>();
  const axeInapplicableSc = new Set<string>();

  for (const p of axeResults.passes) {
    const sc = extractWcagScFromAxeTags(p.tags);
    if (sc && !failedScSet.has(sc) && !NEVER_AUTO_PASS_FROM_AXE.has(sc)) {
      axePassedSc.add(sc);
    }
  }
  for (const i of axeResults.inapplicable) {
    const sc = extractWcagScFromAxeTags(i.tags);
    if (sc && !failedScSet.has(sc) && !axePassedSc.has(sc) && !NEVER_AUTO_NA_FROM_AXE.has(sc)) {
      axeInapplicableSc.add(sc);
    }
  }

  // 2. Capture Accessibility Object Model (ARIA Snapshot)
  let ariaSnapshot = '';
  try {
    const rawSnap = await page.locator('body').ariaSnapshot();
    ariaSnapshot = rawSnap.slice(0, 16_000);
  } catch {
    ariaSnapshot = '';
  }

  // 3. Extract rendered DOM inventory tables (Microsoft Accessibility Insights style)
  const domData = await page.evaluate<{
    title: string;
    lang: string | null;
    viewport: string | null;
    metaDescription: string | null;
    canonicalUrl: string | null;
    hasOgTitle: boolean;
    hasSkipLink: boolean;
    hasMainLandmark: boolean;
    renderBlockingScripts: number;
    renderBlockingStyles: number;
    inlineEventHandlers: number;
    headings: HeadingInstance[];
    landmarks: LandmarkInstance[];
    images: ImageInstance[];
    formControls: FormControlInstance[];
    links: LinkInstance[];
  }>(`(() => {
    const getSelector = (el) => {
      if (el.id) return '#' + CSS.escape(el.id);
      const parts = [];
      let curr = el;
      while (curr && curr.nodeType === Node.ELEMENT_NODE && curr.tagName.toLowerCase() !== 'html') {
        let part = curr.tagName.toLowerCase();
        const parent = curr.parentElement;
        if (parent) {
          const currentTag = curr.tagName;
          const siblings = Array.from(parent.children).filter((c) => c.tagName === currentTag);
          if (siblings.length > 1) {
            part += ':nth-of-type(' + (siblings.indexOf(curr) + 1) + ')';
          }
        }
        parts.unshift(part);
        curr = parent;
        if (parts.length >= 5) break;
      }
      return parts.join(' > ');
    };

    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };

    const getAccessibleName = (el) => {
      const ariaLabel = el.getAttribute('aria-label');
      if (ariaLabel && ariaLabel.trim()) return ariaLabel.trim();

      const labelledBy = el.getAttribute('aria-labelledby');
      if (labelledBy) {
        const text = labelledBy
          .split(/\\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() || '')
          .filter(Boolean)
          .join(' ');
        if (text) return text;
      }

      if (el instanceof HTMLImageElement) {
        return (el.alt || '').trim();
      }

      if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLSelectElement ||
        el instanceof HTMLTextAreaElement
      ) {
        if (el.id) {
          const label = Array.from(document.querySelectorAll('label')).find(
            (l) => l.htmlFor === el.id
          );
          if (label?.textContent?.trim()) return label.textContent.trim();
        }
        const wrapping = el.closest('label');
        if (wrapping?.textContent?.trim()) return wrapping.textContent.trim();
        if (el instanceof HTMLInputElement && el.placeholder) return el.placeholder.trim();
      }

      return (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
    };

    const headings = [];
    let prevLevel = 0;
    for (const el of Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]'))) {
      if (!isVisible(el)) continue;
      const levelAttr = el.getAttribute('aria-level');
      const level = levelAttr
        ? Math.max(1, Math.min(6, parseInt(levelAttr, 10) || 2))
        : parseInt(el.tagName.slice(1), 10) || 2;
      const text = (el.textContent || '').replace(/\\s+/g, ' ').trim();
      const isEmpty = text.length === 0;
      const isSkippedLevel = prevLevel > 0 && level > prevLevel + 1;
      prevLevel = level;
      headings.push({
        level,
        text,
        selector: getSelector(el),
        isEmpty,
        isSkippedLevel
      });
    }

    const landmarkSelectors =
      'header, nav, main, aside, footer, [role="banner"], [role="navigation"], [role="main"], [role="complementary"], [role="contentinfo"], [role="search"]';
    const roleMap = {
      header: 'banner',
      nav: 'navigation',
      main: 'main',
      aside: 'complementary',
      footer: 'contentinfo'
    };
    const landmarks = Array.from(document.querySelectorAll(landmarkSelectors))
      .filter(isVisible)
      .slice(0, 40)
      .map((el) => {
        const tag = el.tagName.toLowerCase();
        const role = el.getAttribute('role') || roleMap[tag] || tag;
        return {
          role,
          tagName: tag,
          label: el.getAttribute('aria-label') || '',
          selector: getSelector(el),
          headingCount: el.querySelectorAll('h1,h2,h3,h4,h5,h6').length
        };
      });

    const images = Array.from(document.querySelectorAll('img'))
      .slice(0, 50)
      .map((img) => {
        const rawAlt = img.getAttribute('alt');
        const isDecorative =
          rawAlt === '' ||
          img.getAttribute('role') === 'presentation' ||
          img.getAttribute('role') === 'none';
        const hasDimensions =
          (img.hasAttribute('width') && img.hasAttribute('height')) ||
          (img.getBoundingClientRect().width > 0 && img.getBoundingClientRect().height > 0);
        return {
          src: img.getAttribute('src') || '(inline/empty)',
          alt: rawAlt,
          isDecorative,
          hasDimensions,
          loading: img.getAttribute('loading'),
          selector: getSelector(img),
          issue: rawAlt === null ? 'Missing alt attribute' : null
        };
      });

    const formControls = Array.from(
      document.querySelectorAll('input:not([type="hidden"]), select, textarea')
    )
      .filter(isVisible)
      .slice(0, 50)
      .map((el) => {
        const tag = el.tagName.toLowerCase();
        const type = el instanceof HTMLInputElement ? el.type : tag;
        const label = getAccessibleName(el);
        const ariaLabel = el.getAttribute('aria-label');
        const labelledBy = el.getAttribute('aria-labelledby');
        const hasForLabel =
          Boolean(el.id) &&
          Array.from(document.querySelectorAll('label')).some((l) => l.htmlFor === el.id);
        const labelMethod = ariaLabel
          ? 'aria-label'
          : labelledBy
            ? 'aria-labelledby'
            : hasForLabel
              ? 'label[for]'
              : el.closest('label')
                ? 'wrapping label'
                : 'none';
        return {
          tagName: tag,
          type,
          name: el.getAttribute('name') || '',
          label,
          labelMethod,
          required: el.hasAttribute('required') || el.getAttribute('aria-required') === 'true',
          autocomplete: el.getAttribute('autocomplete'),
          selector: getSelector(el),
          issue: label ? null : 'Missing programmatic label'
        };
      });

    const links = Array.from(document.querySelectorAll('a[href]'))
      .filter(isVisible)
      .slice(0, 60)
      .map((a) => {
        const text = getAccessibleName(a);
        const href = a.getAttribute('href') || '';
        const target = a.getAttribute('target') || '';
        const rel = (a.getAttribute('rel') || '').toLowerCase();
        const opensNewTab = target === '_blank';
        const hasNoopener = rel.includes('noopener') || rel.includes('noreferrer');
        let issue = null;
        if (!text) issue = 'Empty link name';
        else if (/^(click here|read more|here|more)$/i.test(text)) {
          issue = 'Generic link text';
        }
        return {
          text,
          href,
          opensNewTab,
          hasNoopener,
          selector: getSelector(a),
          issue
        };
      });

    const viewport = document.querySelector('meta[name="viewport"]')?.getAttribute('content') || null;
    const metaDescription =
      document.querySelector('meta[name="description"]')?.getAttribute('content') || null;
    const canonicalUrl =
      document.querySelector('link[rel="canonical"]')?.getAttribute('href') || null;
    const hasOgTitle = Boolean(document.querySelector('meta[property="og:title"]'));
    const skipCandidates = Array.from(document.querySelectorAll('a[href^="#"]'));
    const hasSkipLink = skipCandidates.some((a) =>
      /skip|main content|jump to content/i.test((a.textContent || '') + (a.getAttribute('aria-label') || ''))
    );

    return {
      title: document.title || '',
      lang: document.documentElement.getAttribute('lang'),
      viewport,
      metaDescription,
      canonicalUrl,
      hasOgTitle,
      hasSkipLink,
      hasMainLandmark: landmarks.some((l) => l.role === 'main'),
      renderBlockingScripts: document.querySelectorAll('head script[src]:not([async]):not([defer])').length,
      renderBlockingStyles: document.querySelectorAll('head link[rel="stylesheet"]').length,
      inlineEventHandlers: document.querySelectorAll('[onclick],[onchange],[onsubmit],[onkeydown]').length,
      headings,
      landmarks,
      images,
      formControls,
      links
    };
  })()`);

  // 4. Walk real Tab Stops (WCAG 2.4.1, 2.4.7, 2.4.11, 2.1.2)
  const tabStops: TabStopInstance[] = [];
  const visitedSelectors = new Set<string>();
  let consecutiveSameCount = 0;
  let lastSelector = '';
  let detectedTrapSelector: string | null = null;

  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.scrollTo(0, 0);
  });

  for (let step = 1; step <= maxTabSteps; step++) {
    await page.keyboard.press('Tab');

    const activeInfo = await page.evaluate<{
      selector: string;
      tagName: string;
      role: string;
      accessibleName: string;
      tabIndex: number;
      boundingBox: { x: number; y: number; width: number; height: number };
      hasVisibleFocusIndicator: boolean;
      obscuredPercentage: number;
      obscuredBySelector: string | null;
    } | null>(`(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el === document.documentElement) {
        return null;
      }

      const getSelector = (node) => {
        if (node.id) return '#' + CSS.escape(node.id);
        const parts = [];
        let curr = node;
        while (curr && curr.nodeType === Node.ELEMENT_NODE && curr.tagName.toLowerCase() !== 'html') {
          let part = curr.tagName.toLowerCase();
          const parent = curr.parentElement;
          if (parent) {
            const currentTag = curr.tagName;
            const siblings = Array.from(parent.children).filter((c) => c.tagName === currentTag);
            if (siblings.length > 1) {
              part += ':nth-of-type(' + (siblings.indexOf(curr) + 1) + ')';
            }
          }
          parts.unshift(part);
          curr = parent;
          if (parts.length >= 5) break;
        }
        return parts.join(' > ');
      };

      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);

      const outlineWidth = parseFloat(style.outlineWidth) || 0;
      const hasOutline =
        style.outlineStyle !== 'none' &&
        outlineWidth >= 1 &&
        style.outlineColor !== 'rgba(0, 0, 0, 0)';
      const hasBoxShadow = style.boxShadow !== 'none' && style.boxShadow.trim().length > 0;
      const hasBorderChange = parseFloat(style.borderWidth) >= 2;
      const hasVisibleFocusIndicator = hasOutline || hasBoxShadow || hasBorderChange;

      let obscuredPercentage = 0;
      let obscuredBySelector = null;

      if (rect.width > 0 && rect.height > 0) {
        const samplePoints = [
          [rect.left + rect.width * 0.5, rect.top + rect.height * 0.5],
          [rect.left + 2, rect.top + 2],
          [rect.right - 2, rect.top + 2],
          [rect.left + 2, rect.bottom - 2],
          [rect.right - 2, rect.bottom - 2]
        ];

        let coveredPoints = 0;
        for (const [px, py] of samplePoints) {
          if (px < 0 || py < 0 || px > window.innerWidth || py > window.innerHeight) continue;
          const topEl = document.elementFromPoint(px, py);
          if (topEl && topEl !== el && !el.contains(topEl) && !topEl.contains(el)) {
            let walker = topEl;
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
        el.placeholder ||
        (el.textContent || '').replace(/\\s+/g, ' ').trim();

      return {
        selector: getSelector(el),
        tagName: el.tagName.toLowerCase(),
        role: el.getAttribute('role') || el.tagName.toLowerCase(),
        accessibleName: name.slice(0, 120),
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
    })()`);

    if (!activeInfo) {
      break;
    }

    if (activeInfo.selector === lastSelector) {
      consecutiveSameCount++;
      if (consecutiveSameCount >= 3) {
        detectedTrapSelector = activeInfo.selector;
        findings.push({
          id: formatFindingId('2.1.2', 'ACT-NA', 'keyboard-trap'),
          wcagCriterion: '2.1.2',
          actRuleId: 'ACT-NA',
          ruleSlug: 'keyboard-trap',
          pillar: 'accessibility',
          severity: 'critical',
          title: 'Keyboard focus trap detected',
          description: `Pressing Tab repeatedly kept focus stuck on ${activeInfo.selector}.`,
          selector: activeInfo.selector,
          snippet: activeInfo.accessibleName || activeInfo.tagName,
          remediation:
            'Ensure keyboard focus can move out of this component using Tab, Shift+Tab, or Escape without trapping the user.',
          source: 'playwright-behavioral'
        });
        break;
      }
    } else {
      consecutiveSameCount = 0;
    }

    if (
      tabStops.length > 0 &&
      activeInfo.selector === tabStops[0].selector &&
      visitedSelectors.size > 1
    ) {
      break;
    }

    visitedSelectors.add(activeInfo.selector);
    lastSelector = activeInfo.selector;
    tabStops.push({ step, ...activeInfo });
  }

  // Record focus-visible (2.4.7) & focus-not-obscured (2.4.11) findings from real Tab walk
  const obscuredStops = tabStops.filter((s) => s.obscuredPercentage === 100);
  const missingFocusRingStops = tabStops.filter(
    (s) => !s.hasVisibleFocusIndicator && s.boundingBox.width > 0 && s.boundingBox.height > 0
  );

  for (const stop of obscuredStops.slice(0, 10)) {
    findings.push({
      id: formatFindingId('2.4.11', 'ACT-NA', 'focus-not-obscured'),
      wcagCriterion: '2.4.11',
      actRuleId: 'ACT-NA',
      ruleSlug: 'focus-not-obscured',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Focused element completely obscured by sticky/fixed overlay',
      description: `Element "${stop.accessibleName || stop.tagName}" is 100% covered by ${stop.obscuredBySelector || 'a sticky or fixed overlay'} when reached via Tab.`,
      selector: stop.selector,
      snippet: stop.accessibleName || stop.selector,
      remediation:
        'Add CSS scroll-margin-top / scroll-padding-top matching sticky header height, or reposition floating overlays.',
      source: 'playwright-behavioral'
    });
  }

  for (const stop of missingFocusRingStops.slice(0, 10)) {
    findings.push({
      id: formatFindingId('2.4.7', 'ACT-NA', 'focus-visible-indicator'),
      wcagCriterion: '2.4.7',
      actRuleId: 'ACT-NA',
      ruleSlug: 'focus-visible-indicator',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Focused control lacks visible focus indicator',
      description: `"${stop.accessibleName || stop.tagName}" showed no outline, box-shadow, or thick border when focused via keyboard Tab.`,
      selector: stop.selector,
      snippet: stop.accessibleName || stop.selector,
      remediation:
        'Apply a high-contrast :focus-visible outline (at least 2px solid with >=3:1 contrast) and avoid bare outline: none.',
      source: 'playwright-behavioral'
    });
  }

  // First Tab skip link check (2.4.1)
  const firstStop = tabStops[0];
  const firstTabIsSkipLink = Boolean(
    firstStop &&
      firstStop.tagName === 'a' &&
      /skip|main content|jump to content/i.test(firstStop.accessibleName)
  );

  // 5. WCAG 2.5.8 Target Size (Minimum: 24x24px with inline & 24px spacing clearance exceptions)
  const targetSizeViolations = await page.evaluate<
    Array<{ selector: string; width: number; height: number; name: string }>
  >(`(() => {
    const getSelector = (el) => {
      if (el.id) return '#' + CSS.escape(el.id);
      const parts = [];
      let curr = el;
      while (curr && curr.nodeType === Node.ELEMENT_NODE && curr.tagName.toLowerCase() !== 'html') {
        let part = curr.tagName.toLowerCase();
        const parent = curr.parentElement;
        if (parent) {
          const currentTag = curr.tagName;
          const siblings = Array.from(parent.children).filter((c) => c.tagName === currentTag);
          if (siblings.length > 1) {
            part += ':nth-of-type(' + (siblings.indexOf(curr) + 1) + ')';
          }
        }
        parts.unshift(part);
        curr = parent;
        if (parts.length >= 5) break;
      }
      return parts.join(' > ');
    };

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
      style: window.getComputedStyle(el)
    }));

    const violations = [];

    for (let i = 0; i < rects.length; i++) {
      const { el, rect, style } = rects[i];
      if (rect.width >= 23.5 && rect.height >= 23.5) continue;

      if (style.display === 'inline' && el.closest('p, li, td, dd, blockquote')) {
        continue;
      }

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
          name: (el.getAttribute('aria-label') || el.textContent || el.tagName)
            .replace(/\\s+/g, ' ')
            .trim()
            .slice(0, 60)
        });
      }
    }

    return violations.slice(0, 12);
  })()`);

  for (const v of targetSizeViolations) {
    findings.push({
      id: formatFindingId('2.5.8', 'ACT-NA', 'target-size'),
      wcagCriterion: '2.5.8',
      actRuleId: 'ACT-NA',
      ruleSlug: 'target-size',
      pillar: 'accessibility',
      severity: 'serious',
      title: `Interactive target smaller than 24×24px (${v.width}×${v.height}px)`,
      description: `Control "${v.name}" is ${v.width}×${v.height}px and overlaps the 24px spacing clearance circle of an adjacent target.`,
      selector: v.selector,
      snippet: `${v.width}×${v.height}px — ${v.name}`,
      remediation:
        'Increase padding or min-width/min-height to at least 24×24 CSS px (44×44px recommended for touch).',
      source: 'playwright-behavioral'
    });
  }

  // 6. WCAG 1.4.12 Text Spacing (W3C overrides clipping check)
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
    `
  });

  const clippedContainers = await page.evaluate<
    Array<{ selector: string; textSnippet: string }>
  >(`(() => {
    const getSelector = (el) => {
      if (el.id) return '#' + CSS.escape(el.id);
      const cls =
        el.className && typeof el.className === 'string'
          ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.')
          : '';
      return el.tagName.toLowerCase() + cls;
    };

    const clipped = [];
    const elements = Array.from(
      document.querySelectorAll('div, span, p, a, button, label, h1, h2, h3, h4, li')
    );

    for (const el of elements) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const text = (el.textContent || '').trim();
      if (!text) continue;

      const clipsX =
        (style.overflowX === 'hidden' || style.overflowX === 'clip') &&
        el.scrollWidth > el.clientWidth + 4;
      const clipsY =
        (style.overflowY === 'hidden' || style.overflowY === 'clip') &&
        el.scrollHeight > el.clientHeight + 4;

      if (clipsX || clipsY) {
        clipped.push({
          selector: getSelector(el),
          textSnippet: text.slice(0, 60)
        });
      }
    }
    return clipped.slice(0, 10);
  })()`);

  await spacingStyleTag.evaluate((node) => {
    node.parentNode?.removeChild(node);
  });

  for (const clip of clippedContainers) {
    findings.push({
      id: formatFindingId('1.4.12', 'ACT-NA', 'text-spacing-clipping'),
      wcagCriterion: '1.4.12',
      actRuleId: 'ACT-NA',
      ruleSlug: 'text-spacing-clipping',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Text clipped under WCAG 1.4.12 spacing overrides',
      description: `Container ${clip.selector} ("${clip.textSnippet}") clips text when line-height, letter-spacing, and word-spacing are increased.`,
      selector: clip.selector,
      snippet: clip.textSnippet,
      remediation:
        'Replace fixed heights and overflow: hidden with min-height and flexible wrapping so text can expand cleanly.',
      source: 'playwright-behavioral'
    });
  }

  // 7. WCAG 1.4.10 Reflow at 320x568 CSS px (400% zoom equivalent from 1280px)
  const originalViewport = page.viewportSize() || { width: 1280, height: 720 };
  await page.setViewportSize({ width: 320, height: 568 });
  const reflowIssue = await page.evaluate(() => {
    const docScrollWidth = document.documentElement.scrollWidth;
    const viewportWidth = window.innerWidth;
    if (docScrollWidth <= viewportWidth + 1) return null;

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

  if (reflowIssue) {
    findings.push({
      id: formatFindingId('1.4.10', 'ACT-NA', 'reflow-320px'),
      wcagCriterion: '1.4.10',
      actRuleId: 'ACT-NA',
      ruleSlug: 'reflow-320px',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Horizontal scrolling required at 320px reflow width',
      description: `At 320×568 CSS px, scrollWidth=${reflowIssue.docScrollWidth}px exceeds viewport=${reflowIssue.viewportWidth}px (widest element: ${reflowIssue.widestSelector}).`,
      selector: reflowIssue.widestSelector,
      snippet: `scrollWidth: ${reflowIssue.docScrollWidth}px / viewport: ${reflowIssue.viewportWidth}px`,
      remediation:
        'Use responsive wrapping, max-width: 100%, and flexible grid/flex columns so content reflows vertically at 320px.',
      source: 'playwright-behavioral'
    });
  }

  // 8. WCAG 1.4.4 Resize Text proxy at 640x568 CSS px (200% zoom equivalent from 1280px)
  await page.setViewportSize({ width: 640, height: 568 });
  const zoom200Issue = await page.evaluate(() => {
    const docScrollWidth = document.documentElement.scrollWidth;
    const viewportWidth = window.innerWidth;
    if (docScrollWidth <= viewportWidth + 1) return null;
    return { docScrollWidth, viewportWidth };
  });

  await page.setViewportSize(originalViewport);

  // Build deterministic behavioral check results & auto-fill keyboard checks
  const behavioralChecks: Record<string, BehavioralCheckResult> = {
    'kb-skip-link': {
      id: 'kb-skip-link',
      wcag: '2.4.1',
      label: 'First Tab stop is a skip-to-content link',
      status: firstTabIsSkipLink ? 'pass' : domData.hasSkipLink ? 'fail' : 'fail',
      summary: firstTabIsSkipLink
        ? `First Tab press focused "${firstStop.accessibleName}" (${firstStop.selector}).`
        : domData.hasSkipLink
          ? `Skip link exists in DOM, but first Tab focused "${firstStop?.accessibleName || firstStop?.selector || 'nothing'}" instead.`
          : 'No skip-to-content link detected at first Tab stop.',
      evidenceCount: tabStops.length > 0 ? 1 : 0
    },
    'kb-focus-visible': {
      id: 'kb-focus-visible',
      wcag: '2.4.7',
      label: 'Visible focus indicator across Tab stops',
      status:
        tabStops.length === 0
          ? 'na'
          : missingFocusRingStops.length === 0
            ? 'pass'
            : 'fail',
      summary:
        tabStops.length === 0
          ? 'No keyboard-focusable controls discovered.'
          : missingFocusRingStops.length === 0
            ? `All ${tabStops.length} sampled Tab stops displayed an outline, box-shadow, or border indicator.`
            : `${missingFocusRingStops.length} of ${tabStops.length} Tab stops lacked a visible focus ring.`,
      evidenceCount: missingFocusRingStops.length
    },
    'kb-focus-obscured': {
      id: 'kb-focus-obscured',
      wcag: '2.4.11',
      label: 'Focused elements not fully covered by sticky overlays',
      status:
        tabStops.length === 0 ? 'na' : obscuredStops.length === 0 ? 'pass' : 'fail',
      summary:
        tabStops.length === 0
          ? 'No keyboard-focusable controls discovered.'
          : obscuredStops.length === 0
            ? `Checked ${tabStops.length} Tab stops; none were 100% covered by fixed/sticky elements.`
            : `${obscuredStops.length} Tab stop(s) were completely obscured by sticky/fixed elements.`,
      evidenceCount: obscuredStops.length
    },
    'kb-no-trap': {
      id: 'kb-no-trap',
      wcag: '2.1.2',
      label: 'No keyboard focus traps during Tab traversal',
      status: detectedTrapSelector ? 'fail' : 'pass',
      summary: detectedTrapSelector
        ? `Focus remained trapped on ${detectedTrapSelector} after repeated Tab presses.`
        : `Stepped cleanly across ${tabStops.length} Tab stops without trapping focus.`,
      evidenceCount: tabStops.length
    },
    'kb-reflow-320': {
      id: 'kb-reflow-320',
      wcag: '1.4.10',
      label: '320px CSS viewport reflow check',
      status: reflowIssue ? 'fail' : 'pass',
      summary: reflowIssue
        ? `Horizontal overflow at 320px (${reflowIssue.docScrollWidth}px > ${reflowIssue.viewportWidth}px at ${reflowIssue.widestSelector}).`
        : 'No horizontal page overflow detected at 320×568 CSS px.',
      evidenceCount: reflowIssue ? 1 : 0
    },
    'kb-zoom-200': {
      id: 'kb-zoom-200',
      wcag: '1.4.4',
      label: '200% zoom viewport width check (640px)',
      status: zoom200Issue ? 'fail' : 'pass',
      summary: zoom200Issue
        ? `Horizontal overflow at 640px width (${zoom200Issue.docScrollWidth}px > ${zoom200Issue.viewportWidth}px). Confirm visually at 200% zoom.`
        : 'No horizontal overflow at 640×568 CSS px (200% zoom equivalent). Confirm text clarity visually.',
      evidenceCount: zoom200Issue ? 1 : 0
    },
    'kb-text-spacing': {
      id: 'kb-text-spacing',
      wcag: '1.4.12',
      label: 'W3C text spacing override clipping check',
      status: clippedContainers.length === 0 ? 'pass' : 'fail',
      summary:
        clippedContainers.length === 0
          ? 'No overflow clipping detected after injecting 1.5× line height, 0.12em letter spacing, and 0.16em word spacing.'
          : `${clippedContainers.length} container(s) clipped text under W3C text spacing overrides.`,
      evidenceCount: clippedContainers.length
    },
    'kb-target-size': {
      id: 'kb-target-size',
      wcag: '2.5.8',
      label: 'Interactive pointer target size (≥24×24px)',
      status: targetSizeViolations.length === 0 ? 'pass' : 'fail',
      summary:
        targetSizeViolations.length === 0
          ? 'All checked interactive targets met 24×24px or spacing clearance.'
          : `${targetSizeViolations.length} interactive target(s) failed the 24×24px minimum size/spacing check.`,
      evidenceCount: targetSizeViolations.length
    }
  };

  // 9. Extra deterministic conformity-checklist probes (testID-025, 011, 072, 065, 037, 050, 063, 071 hint, 034 hint)
  const extraProbe = await page.evaluate<{
    colorPairIssues: Array<{ selector: string; reason: string }>;
    labelInNameIssues: Array<{ selector: string; visible: string; label: string }>;
    newWindowIssues: Array<{ selector: string; text: string }>;
    iframeIssues: string[];
    clickableNonInteractive: string[];
    orientationLocked: boolean;
    autoplayMediaCount: number;
    downloadLinksWithoutType: Array<{ text: string; href: string }>;
    liveRegionCount: number;
    tableCount: number;
    radioCheckboxGroupCount: number;
    fieldsetCount: number;
  }>(`(() => {
    const getSel = (el) => {
      if (el.id) return '#' + CSS.escape(el.id);
      const cls = el.className && typeof el.className === 'string'
        ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.')
        : '';
      return el.tagName.toLowerCase() + cls;
    };

    // testID-025: Authored CSS color vs background-color / background-image pairing
    const colorPairIssues = [];
    const checkedRules = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      if (!rules) continue;
      for (const rule of Array.from(rules)) {
        if (!rule.style || !rule.selectorText) continue;
        const hasColor = Boolean(rule.style.getPropertyValue('color'));
        const hasBgColor = Boolean(rule.style.getPropertyValue('background-color'));
        const hasBgImage = Boolean(rule.style.getPropertyValue('background-image'));
        if (hasColor || hasBgColor || hasBgImage) {
          checkedRules.push({ sel: rule.selectorText, hasColor, hasBgColor, hasBgImage });
        }
      }
    }
    const bgDeclSelectors = checkedRules.filter((r) => r.hasBgColor).map((r) => r.sel);
    const hasRootBg = (() => {
      const htmlBg = window.getComputedStyle(document.documentElement).backgroundColor;
      const bodyBg = window.getComputedStyle(document.body).backgroundColor;
      return (
        (htmlBg && htmlBg !== 'rgba(0, 0, 0, 0)' && htmlBg !== 'transparent') ||
        (bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)' && bodyBg !== 'transparent') ||
        bgDeclSelectors.some((s) => s === 'html' || s === 'body' || s === ':root')
      );
    })();
    for (const r of checkedRules) {
      if (r.hasBgImage && !r.hasBgColor) {
        colorPairIssues.push({
          selector: r.sel.slice(0, 80),
          reason: 'Sets background-image without a fallback background-color'
        });
      } else if (r.hasColor && !r.hasBgColor && !hasRootBg) {
        colorPairIssues.push({
          selector: r.sel.slice(0, 80),
          reason: 'Sets CSS color without a background-color on the rule or document root'
        });
      }
      if (colorPairIssues.length >= 8) break;
    }
    // Also inspect inline style attributes
    for (const el of Array.from(document.querySelectorAll('[style]'))) {
      const s = el.getAttribute('style') || '';
      const hasColor = /(?:^|;)\\s*color\\s*:/i.test(s);
      const hasBgColor = /background-color\\s*:/i.test(s) || /background\\s*:\\s*(?:#|rgb|hsl|[a-z]+)/i.test(s);
      const hasBgImage = /background-image\\s*:/i.test(s);
      if (hasBgImage && !hasBgColor) {
        colorPairIssues.push({ selector: getSel(el), reason: 'Inline background-image lacks background-color' });
      } else if (hasColor && !hasBgColor && !hasRootBg) {
        colorPairIssues.push({ selector: getSel(el), reason: 'Inline color lacks background-color fallback' });
      }
      if (colorPairIssues.length >= 10) break;
    }

    // testID-011: Label in Name (WCAG 2.5.3)
    const labelInNameIssues = [];
    for (const el of Array.from(document.querySelectorAll('a[href], button, [role="button"], [role="link"]'))) {
      const st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') continue;
      const ariaLabel = (el.getAttribute('aria-label') || '').trim();
      if (!ariaLabel) continue;
      const visible = (el.textContent || '').replace(/\\s+/g, ' ').trim();
      if (!visible || visible.length < 2) continue;
      if (!ariaLabel.toLowerCase().includes(visible.toLowerCase())) {
        labelInNameIssues.push({
          selector: getSel(el),
          visible: visible.slice(0, 60),
          label: ariaLabel.slice(0, 60)
        });
      }
      if (labelInNameIssues.length >= 8) break;
    }

    // testID-072: Links opening in a new window/tab without warning
    const newWindowIssues = [];
    for (const a of Array.from(document.querySelectorAll('a[target="_blank"]'))) {
      const combined = (
        (a.textContent || '') + ' ' + (a.getAttribute('aria-label') || '') + ' ' + (a.getAttribute('title') || '')
      ).toLowerCase();
      if (!/(new tab|new window|external|opens in|tab\\b|window\\b|nouvel onglet|neues fenster|neuer tab)/i.test(combined)) {
        newWindowIssues.push({
          selector: getSel(a),
          text: (a.textContent || a.getAttribute('aria-label') || a.getAttribute('href') || '').trim().slice(0, 60)
        });
      }
    }

    // testID-065: iframe missing title
    const iframeIssues = Array.from(document.querySelectorAll('iframe'))
      .filter((f) => !(f.getAttribute('title') || '').trim())
      .map((f) => getSel(f));

    // testID-037: non-interactive clickable elements lacking keyboard access
    const clickableNonInteractive = Array.from(document.querySelectorAll('div[onclick], span[onclick], li[onclick], p[onclick]'))
      .filter((el) => {
        const hasRole = el.hasAttribute('role');
        const hasTab = el.hasAttribute('tabindex') && el.getAttribute('tabindex') !== '-1';
        return !(hasRole && hasTab);
      })
      .map((el) => getSel(el))
      .slice(0, 10);

    // testID-050: CSS orientation lock
    let orientationLocked = false;
    for (const sheet of Array.from(document.styleSheets)) {
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      if (!rules) continue;
      for (const rule of Array.from(rules)) {
        const text = (rule.cssText || '').toLowerCase();
        if (text.includes('orientation:') && (text.includes('display: none') || text.includes('visibility: hidden') || text.includes('rotate('))) {
          orientationLocked = true;
          break;
        }
      }
      if (orientationLocked) break;
    }

    // testID-063: autoplay media without controls / muted
    const autoplayMediaCount = Array.from(document.querySelectorAll('audio[autoplay], video[autoplay]'))
      .filter((m) => !m.hasAttribute('controls') && !m.hasAttribute('muted'))
      .length;

    // testID-071 hint: download links missing file format text
    const downloadLinksWithoutType = [];
    for (const a of Array.from(document.querySelectorAll('a[href]'))) {
      const href = a.getAttribute('href') || '';
      const extMatch = /\\.(pdf|docx?|xlsx?|pptx?|zip|mp3|mp4|csv)(?:[?#]|$)/i.exec(href);
      if (!extMatch && !a.hasAttribute('download')) continue;
      const label = ((a.textContent || '') + ' ' + (a.getAttribute('aria-label') || '')).toLowerCase();
      const ext = extMatch ? extMatch[1].toLowerCase() : 'download';
      if (!label.includes(ext) && !/\\b(pdf|doc|xls|ppt|zip|mp3|mp4|csv|download)\\b/i.test(label)) {
        downloadLinksWithoutType.push({
          text: (a.textContent || '').trim().slice(0, 60) || '(unnamed link)',
          href: href.slice(0, 80)
        });
      }
    }

    return {
      colorPairIssues,
      labelInNameIssues,
      newWindowIssues,
      iframeIssues,
      clickableNonInteractive,
      orientationLocked,
      autoplayMediaCount,
      downloadLinksWithoutType,
      liveRegionCount: document.querySelectorAll('[aria-live], [role="status"], [role="alert"]').length,
      tableCount: document.querySelectorAll('table').length,
      radioCheckboxGroupCount: document.querySelectorAll('input[type="radio"], input[type="checkbox"]').length,
      fieldsetCount: document.querySelectorAll('fieldset').length
    };
  })()`);

  for (const issue of extraProbe.colorPairIssues.slice(0, 5)) {
    findings.push({
      id: formatFindingId('1.4.3', 'ACT-NA', 'css-color-bg-pair'),
      wcagCriterion: '1.4.3',
      actRuleId: 'ACT-NA',
      ruleSlug: 'css-color-bg-pair',
      pillar: 'accessibility',
      severity: 'moderate',
      title: 'CSS color or background-image missing background-color pairing',
      description: `${issue.reason} on ${issue.selector}.`,
      selector: issue.selector,
      snippet: issue.reason,
      remediation:
        'Define an explicit fallback background-color whenever setting CSS color or background-image so high-contrast overrides remain readable.',
      source: 'playwright-behavioral'
    });
  }

  for (const issue of extraProbe.labelInNameIssues) {
    findings.push({
      id: formatFindingId('2.5.3', '2ee8b8', 'label-in-name'),
      wcagCriterion: '2.5.3',
      actRuleId: '2ee8b8',
      ruleSlug: 'label-in-name',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Accessible name omits visible label text',
      description: `Control shows "${issue.visible}" but aria-label is "${issue.label}".`,
      selector: issue.selector,
      snippet: `visible="${issue.visible}" vs aria-label="${issue.label}"`,
      remediation: 'Start or include the visible text verbatim inside aria-label so voice-control users can target it.',
      source: 'playwright-behavioral'
    });
  }

  for (const issue of extraProbe.newWindowIssues.slice(0, 8)) {
    findings.push({
      id: formatFindingId(null, 'ACT-NA', 'new-window-no-warning'),
      wcagCriterion: null,
      actRuleId: 'ACT-NA',
      ruleSlug: 'new-window-no-warning',
      pillar: 'best-practices',
      severity: 'minor',
      title: 'Link opens in a new tab without notifying users',
      description: `Link "${issue.text}" uses target="_blank" without indicating it opens in a new tab or window.`,
      selector: issue.selector,
      snippet: issue.text,
      remediation: 'Append "(opens in new tab)" visually or via visually hidden text/aria-label.',
      source: 'playwright-behavioral'
    });
  }

  for (const selector of extraProbe.clickableNonInteractive) {
    findings.push({
      id: formatFindingId('2.1.1', 'ACT-NA', 'clickable-non-interactive'),
      wcagCriterion: '2.1.1',
      actRuleId: 'ACT-NA',
      ruleSlug: 'clickable-non-interactive',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Clickable non-interactive element lacks keyboard role/tabindex',
      description: `Element ${selector} attaches an inline onclick handler without both a semantic ARIA role and a non-negative tabindex.`,
      selector,
      snippet: `${selector} (onclick without role/tabindex)`,
      remediation: 'Replace with a native <button> or <a>, or add role="button", tabindex="0", and Enter/Space keyboard handlers.',
      source: 'playwright-behavioral'
    });
  }

  // Auto-populate conformity checklist outcomes & concise evidence notes
  const checklistOutcomes: Record<string, ChecklistOutcome> = {};
  const checklistNotes: Record<string, string> = {};
  const checklistSources: Record<string, 'playwright' | 'manual'> = {};

  const setAutoCheck = (id: string, status: ChecklistOutcome, note: string) => {
    checklistOutcomes[id] = status;
    checklistNotes[id] = note;
    checklistSources[id] = 'playwright';
  };
  const setHintOnly = (id: string, note: string) => {
    checklistNotes[id] = note;
  };

  const hasViolation = (slugPattern: RegExp) =>
    findings.some((f) => slugPattern.test(f.ruleSlug));

  // Form
  const unlabeledForms = domData.formControls.filter((c) => !c.label.trim());
  setAutoCheck(
    'testID-001',
    domData.formControls.length === 0 ? 'na' : unlabeledForms.length === 0 ? 'pass' : 'fail',
    domData.formControls.length === 0
      ? 'No visible form inputs found on this page.'
      : unlabeledForms.length === 0
        ? `All ${domData.formControls.length} visible form control(s) have a label.`
        : `${unlabeledForms.length} of ${domData.formControls.length} control(s) lacked a visible/programmatic label.`
  );
  setAutoCheck(
    'testID-067',
    domData.formControls.length === 0 ? 'na' : hasViolation(/^label$|form-label|select-name|aria-input-field-name/) || unlabeledForms.length > 0 ? 'fail' : 'pass',
    domData.formControls.length === 0
      ? 'No form controls detected.'
      : unlabeledForms.length > 0 || hasViolation(/^label$|form-label|select-name/)
        ? 'One or more form controls lacked an accessible name.'
        : 'All visible form controls expose an accessible name.'
  );
  const missingAc = domData.formControls.filter(
    (c) =>
      !c.autocomplete &&
      /email|tel|password|name|address|zip|postal|city|country/i.test(`${c.type} ${c.name} ${c.label}`)
  );
  setAutoCheck(
    'testID-012',
    domData.formControls.length === 0 ? 'na' : missingAc.length === 0 && !hasViolation(/autocomplete-valid/) ? 'pass' : 'fail',
    missingAc.length > 0
      ? `${missingAc.length} personal-data field(s) missing autocomplete token.`
      : 'Checked personal-data inputs for autocomplete attributes.'
  );
  setHintOnly(
    'testID-003',
    extraProbe.radioCheckboxGroupCount > 0
      ? `Playwright detected ${extraProbe.radioCheckboxGroupCount} radio/checkbox input(s) and ${extraProbe.fieldsetCount} <fieldset> element(s). Confirm logical grouping.`
      : 'No radio/checkbox groups detected on this page.'
  );
  const requiredCount = domData.formControls.filter((c) => c.required).length;
  setHintOnly(
    'testID-004',
    requiredCount > 0
      ? `Playwright detected ${requiredCount} required/aria-required field(s). Confirm visual required indicator.`
      : 'No required attributes detected.'
  );

  // Textual Content
  const skippedHeadings = domData.headings.filter((h) => h.isSkippedLevel);
  const emptyHeadings = domData.headings.filter((h) => h.isEmpty);
  setAutoCheck(
    'testID-010',
    domData.headings.length === 0 ? 'fail' : skippedHeadings.length === 0 && emptyHeadings.length === 0 ? 'pass' : 'fail',
    domData.headings.length === 0
      ? 'No heading elements found on the page.'
      : `${domData.headings.length} heading(s) found (${skippedHeadings.length} skipped level, ${emptyHeadings.length} empty).`
  );
  setAutoCheck(
    'testID-084',
    domData.headings.length > 0 ? 'pass' : 'fail',
    domData.headings.length > 0
      ? `Found ${domData.headings.length} heading element(s) structuring the page.`
      : 'No heading elements found.'
  );
  setAutoCheck(
    'testID-021',
    domData.lang && !hasViolation(/html-has-lang|html-lang-valid/) ? 'pass' : 'fail',
    domData.lang ? `Root <html lang="${domData.lang}"> verified.` : 'Missing root <html lang> attribute.'
  );
  setAutoCheck(
    'testID-023',
    extraProbe.tableCount === 0 ? 'na' : hasViolation(/td-headers-attr|th-has-data-cells|table-fake-caption|scope-attr-valid/) ? 'fail' : 'pass',
    extraProbe.tableCount === 0 ? 'No <table> elements on this page.' : `Checked ${extraProbe.tableCount} table(s) via axe-core.`
  );
  setAutoCheck(
    'testID-064',
    hasViolation(/duplicate-id/) ? 'fail' : 'pass',
    'No duplicate active ID errors detected (note: 4.1.1 Parsing is obsolete in WCAG 2.2).'
  );
  setAutoCheck(
    'testID-068',
    domData.hasMainLandmark ? 'pass' : 'fail',
    `Detected ${domData.landmarks.length} landmark(s); <main> is ${domData.hasMainLandmark ? 'present' : 'missing'}.`
  );
  setHintOnly(
    'testID-017',
    domData.title ? `Playwright read <title>${domData.title}</title>. Confirm wording clearly describes the page.` : 'Playwright detected an empty or missing <title>.'
  );

  // Non-text Content
  setAutoCheck(
    'testID-065',
    extraProbe.iframeIssues.length === 0 ? (await page.locator('iframe').count()) === 0 ? 'na' : 'pass' : 'fail',
    extraProbe.iframeIssues.length === 0
      ? 'No untitled <iframe> elements found.'
      : `${extraProbe.iframeIssues.length} <iframe> element(s) missing title attribute.`
  );
  const missingAlt = domData.images.filter((i) => i.issue);
  setHintOnly(
    'testID-013',
    domData.images.length === 0
      ? 'No <img> elements found.'
      : missingAlt.length > 0
        ? `Playwright found ${missingAlt.length} of ${domData.images.length} image(s) missing alt.`
        : `All ${domData.images.length} image(s) include alt; confirm descriptions are meaningful.`
  );

  // Colors and contrasts (testID-024 & testID-025!)
  const contrastFails = findings.filter((f) => f.ruleSlug === 'color-contrast');
  setAutoCheck(
    'testID-024',
    contrastFails.length === 0 ? 'pass' : 'fail',
    contrastFails.length === 0
      ? 'axe-core measured rendered text contrast with 0 violations on sampled elements.'
      : `axe-core found ${contrastFails.length} text contrast violation(s) below WCAG 1.4.3 thresholds.`
  );
  setAutoCheck(
    'testID-025',
    extraProbe.colorPairIssues.length === 0 ? 'pass' : 'fail',
    extraProbe.colorPairIssues.length === 0
      ? 'All inspected CSS color and background-image rules have background-color coverage.'
      : `Found ${extraProbe.colorPairIssues.length} CSS rule(s) missing background-color pairing (${extraProbe.colorPairIssues[0].selector}).`
  );

  // Common navigation
  setAutoCheck(
    'testID-011',
    extraProbe.labelInNameIssues.length === 0 ? 'pass' : 'fail',
    extraProbe.labelInNameIssues.length === 0
      ? 'All checked buttons and links include their visible label text inside aria-label.'
      : `${extraProbe.labelInNameIssues.length} control(s) have aria-label text omitting their visible label.`
  );
  setAutoCheck(
    'testID-029',
    domData.hasSkipLink || domData.hasMainLandmark ? 'pass' : 'fail',
    domData.hasSkipLink
      ? 'Skip-to-content mechanism detected.'
      : domData.hasMainLandmark
        ? '<main> landmark present, but no skip link detected.'
        : 'Neither skip link nor <main> landmark detected.'
  );
  setAutoCheck(
    'testID-072',
    extraProbe.newWindowIssues.length === 0 ? 'pass' : 'fail',
    extraProbe.newWindowIssues.length === 0
      ? 'All target="_blank" links notify users (or no new-tab links present).'
      : `${extraProbe.newWindowIssues.length} target="_blank" link(s) did not warn users of opening in a new tab.`
  );
  setAutoCheck(
    'testID-073',
    domData.hasMainLandmark && domData.landmarks.length >= 2 ? 'pass' : 'fail',
    `Found ${domData.landmarks.length} landmark region(s).`
  );
  setAutoCheck(
    'testID-074',
    behavioralChecks['kb-skip-link'].status,
    behavioralChecks['kb-skip-link'].summary
  );
  setHintOnly(
    'testID-071',
    extraProbe.downloadLinksWithoutType.length > 0
      ? `Playwright flagged ${extraProbe.downloadLinksWithoutType.length} download link(s) missing file type (e.g., "${extraProbe.downloadLinksWithoutType[0].text}"). Confirm wording & file size.`
      : 'No ambiguous document download links detected by file extension. Confirm wording if downloads are dynamically generated.'
  );
  setHintOnly(
    'testID-034',
    `Playwright detected ${extraProbe.liveRegionCount} live-region element(s) ([aria-live], role="status", role="alert"). Confirm async announcements with a screen reader.`
  );
  const emptyGenericLinks = domData.links.filter((l) => l.issue);
  setHintOnly(
    'testID-028',
    emptyGenericLinks.length > 0
      ? `Playwright flagged ${emptyGenericLinks.length} empty/generic link label(s). Confirm clarity in context.`
      : `All ${domData.links.length} visible links have non-generic text; confirm contextual clarity.`
  );

  // Keyboard navigation
  setAutoCheck(
    'testID-037',
    extraProbe.clickableNonInteractive.length === 0 ? 'pass' : 'fail',
    extraProbe.clickableNonInteractive.length === 0
      ? 'No clickable non-interactive <div>/<span>/<p>/<li> elements missing keyboard role/tabindex.'
      : `${extraProbe.clickableNonInteractive.length} clickable non-interactive element(s) lack keyboard role/tabindex.`
  );
  setAutoCheck(
    'testID-038',
    behavioralChecks['kb-no-trap'].status,
    behavioralChecks['kb-no-trap'].summary
  );
  setAutoCheck(
    'testID-041',
    behavioralChecks['kb-focus-visible'].status,
    behavioralChecks['kb-focus-visible'].summary
  );

  // Layout
  setAutoCheck(
    'testID-042',
    behavioralChecks['kb-zoom-200'].status,
    behavioralChecks['kb-zoom-200'].summary
  );
  setAutoCheck(
    'testID-043',
    behavioralChecks['kb-reflow-320'].status,
    behavioralChecks['kb-reflow-320'].summary
  );
  setAutoCheck(
    'testID-044',
    behavioralChecks['kb-text-spacing'].status,
    behavioralChecks['kb-text-spacing'].summary
  );
  setAutoCheck(
    'testID-076',
    behavioralChecks['kb-target-size'].status,
    `${behavioralChecks['kb-target-size'].summary} (Tested at WCAG 2.2 AA 24×24px minimum.)`
  );

  // Touch & interactions
  setAutoCheck(
    'testID-050',
    extraProbe.orientationLocked ? 'fail' : 'pass',
    extraProbe.orientationLocked
      ? 'Detected CSS @media (orientation: ...) rule hiding or rotating content.'
      : 'No forced CSS orientation lock detected.'
  );

  // Multimedia
  setAutoCheck(
    'testID-063',
    extraProbe.autoplayMediaCount === 0 ? 'na' : 'fail',
    extraProbe.autoplayMediaCount === 0
      ? 'No unmuted autoplay audio/video lacking controls detected.'
      : `${extraProbe.autoplayMediaCount} autoplay media element(s) lacked controls/muted.`
  );

  // Assistive technology
  const ariaViolations = findings.filter((f) => /^aria-/.test(f.ruleSlug));
  setAutoCheck(
    'testID-066',
    ariaViolations.length === 0 ? 'pass' : 'fail',
    ariaViolations.length === 0
      ? 'axe-core reported 0 ARIA role/name/state compatibility violations.'
      : `axe-core reported ${ariaViolations.length} ARIA compatibility violation(s).`
  );

  // Auto-fill keyboard checks (explicitly tagged as source: 'playwright')
  // Intentionally leaves 'kb-tab-order' (logical visual sequence judgment) and 'kb-sr-announce' (screen reader) PENDING for human verification!
  const keyboardChecks: Record<string, KeyboardCheckRecord> = {};
  for (const [id, result] of Object.entries(behavioralChecks)) {
    keyboardChecks[id] = {
      status: result.status,
      note: `[Playwright] ${result.summary}`,
      source: 'playwright'
    };
  }

  // 10. WCAG 2.2 AA Matrix applicability probe (media, forms, auth, drag-and-drop, meta refresh)
  const applicabilityProbe = await page.evaluate<{
    audioCount: number;
    videoCount: number;
    mediaEmbedCount: number;
    passwordCount: number;
    authFormDetected: boolean;
    draggableCount: number;
    metaRefreshFound: boolean;
    ariaLabelCount: number;
    personalInputCount: number;
    emptyHeadingCount: number;
    emptyLabelCount: number;
  }>(`(() => {
    const mediaIframeRe = /(youtube\\.com|youtu\\.be|vimeo\\.com|dailymotion\\.com|wistia\\.com|loom\\.com|soundcloud\\.com|spotify\\.com|twitch\\.tv|brightcove|panopto|embed.*video|player)/i;
    const iframes = Array.from(document.querySelectorAll('iframe'));
    const mediaEmbedCount =
      iframes.filter((f) => mediaIframeRe.test(f.getAttribute('src') || '')).length +
      document.querySelectorAll('object, embed').length;

    const passwordCount = document.querySelectorAll('input[type="password"]').length;
    const authFormDetected =
      passwordCount > 0 ||
      Boolean(document.querySelector('input[autocomplete="one-time-code"], input[autocomplete="current-password"]')) ||
      Array.from(document.querySelectorAll('form')).some((f) =>
        /(login|log-in|signin|sign-in|auth|sso)/i.test(f.getAttribute('action') || '')
      );

    const draggableCount = document.querySelectorAll(
      '[draggable="true"], [aria-grabbed], [ondragstart], [ondrop]'
    ).length;

    const metaRefreshFound = Array.from(document.querySelectorAll('meta[http-equiv]')).some(
      (m) => (m.getAttribute('http-equiv') || '').toLowerCase() === 'refresh'
    );

    const personalInputCount = Array.from(
      document.querySelectorAll('input:not([type="hidden"]), select, textarea')
    ).filter((el) => {
      const hint = [
        el.getAttribute('type') || '',
        el.getAttribute('name') || '',
        el.getAttribute('id') || '',
        el.getAttribute('autocomplete') || ''
      ].join(' ');
      return /(email|tel|password|given-name|family-name|fname|lname|address|postal|zip|city|country|bday)/i.test(hint);
    }).length;

    const emptyHeadingCount = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).filter(
      (h) => !(h.textContent || '').trim()
    ).length;

    const emptyLabelCount = Array.from(document.querySelectorAll('label')).filter(
      (l) => !(l.textContent || '').trim()
    ).length;

    return {
      audioCount: document.querySelectorAll('audio').length,
      videoCount: document.querySelectorAll('video').length,
      mediaEmbedCount,
      passwordCount,
      authFormDetected,
      draggableCount,
      metaRefreshFound,
      ariaLabelCount: document.querySelectorAll('[aria-label]').length,
      personalInputCount,
      emptyHeadingCount,
      emptyLabelCount
    };
  })()`);

  if (applicabilityProbe.metaRefreshFound) {
    findings.push({
      id: formatFindingId('2.2.1', 'bc659a', 'meta-refresh'),
      wcagCriterion: '2.2.1',
      actRuleId: 'bc659a',
      ruleSlug: 'meta-refresh',
      pillar: 'accessibility',
      severity: 'critical',
      title: 'Automatic page refresh/redirect via meta http-equiv="refresh"',
      description: 'Page uses a timed meta refresh which prevents users from adjusting time limits.',
      selector: 'meta[http-equiv="refresh"]',
      snippet: '<meta http-equiv="refresh">',
      remediation: 'Remove automatic meta refresh or provide a user control to pause/extend the timer.',
      source: 'playwright-behavioral'
    });
  }

  // Recompute failed WCAG criteria after all Playwright behavioral/probe findings were pushed
  const allFailedScSet = new Set(
    findings.map((f) => f.wcagCriterion).filter((sc): sc is string => Boolean(sc))
  );

  // Merge behavioral pass criteria with axe-core pass criteria & honest N/A criteria
  const passedCriteriaSet = new Set<string>(axePassedSc);
  const criteriaNotes: Record<string, string> = {};

  const setPass = (sc: string, note: string) => {
    if (!allFailedScSet.has(sc)) {
      passedCriteriaSet.add(sc);
      axeInapplicableSc.delete(sc);
      criteriaNotes[sc] = note;
    }
  };

  const setNA = (sc: string, note: string) => {
    if (!allFailedScSet.has(sc) && !passedCriteriaSet.has(sc)) {
      axeInapplicableSc.add(sc);
      criteriaNotes[sc] = note;
    }
  };

  for (const result of Object.values(behavioralChecks)) {
    if (result.status === 'pass' && !allFailedScSet.has(result.wcag) && result.wcag !== '1.4.4') {
      setPass(result.wcag, `Playwright: ${result.summary}`);
    }
  }

  // Deterministic pass / N/A from extra Playwright probes
  if (domData.title.trim()) {
    setPass('2.4.2', `Playwright: Non-empty <title> "${domData.title.trim().slice(0, 80)}" present.`);
  }
  if (domData.lang && !hasViolation(/html-has-lang|html-lang-valid/)) {
    setPass('3.1.1', `Playwright: Valid root <html lang="${domData.lang}"> attribute detected.`);
  }
  if (!extraProbe.orientationLocked) {
    setPass('1.3.4', 'Playwright: No forced CSS @media (orientation: ...) lock detected.');
  }
  if (extraProbe.clickableNonInteractive.length === 0 && !detectedTrapSelector) {
    setPass('2.1.1', 'Playwright: No clickable non-interactive elements lacking keyboard role/tabindex.');
  }
  if (applicabilityProbe.ariaLabelCount === 0) {
    setNA('2.5.3', 'Playwright: No aria-label overrides present; visible labels match accessible names by default.');
  } else if (extraProbe.labelInNameIssues.length === 0) {
    setPass('2.5.3', `Playwright: All ${applicabilityProbe.ariaLabelCount} aria-label control(s) preserve visible label text.`);
  }

  // Media criteria (1.2.1 - 1.2.5, 1.4.2)
  const hasAnyAudio = applicabilityProbe.audioCount > 0 || applicabilityProbe.mediaEmbedCount > 0;
  const hasAnyVideo = applicabilityProbe.videoCount > 0 || applicabilityProbe.mediaEmbedCount > 0;
  if (!hasAnyAudio && !hasAnyVideo) {
    setNA('1.2.1', 'Playwright: No <audio>, <video>, or embedded media players detected on this page.');
  }
  if (!hasAnyVideo) {
    const noVideoMsg = 'Playwright: No <video> elements or embedded video players detected on this page.';
    setNA('1.2.2', noVideoMsg);
    setNA('1.2.3', noVideoMsg);
    setNA('1.2.4', noVideoMsg);
    setNA('1.2.5', noVideoMsg);
  }
  if (!hasAnyAudio && extraProbe.autoplayMediaCount === 0) {
    setNA('1.4.2', 'Playwright: No <audio> or auto-playing media detected on this page.');
  }

  // Form / auth criteria (1.3.5, 3.3.1, 3.3.2, 3.3.3, 3.3.4, 3.3.7, 3.3.8)
  const hasForms = domData.formControls.length > 0;
  if (!hasForms) {
    const noFormMsg = 'Playwright: No visible form controls detected on this page.';
    setNA('1.3.5', noFormMsg);
    setNA('3.3.1', noFormMsg);
    setNA('3.3.2', noFormMsg);
    setNA('3.3.3', noFormMsg);
    setNA('3.3.4', noFormMsg);
    setNA('3.3.7', noFormMsg);
  } else {
    if (applicabilityProbe.personalInputCount === 0) {
      setNA('1.3.5', 'Playwright: Form controls exist, but no personal-data input fields were detected.');
    } else if (missingAc.length === 0 && !hasViolation(/autocomplete-valid/)) {
      setPass('1.3.5', `Playwright: Checked ${applicabilityProbe.personalInputCount} personal-data field(s); autocomplete tokens present.`);
    }
    if (unlabeledForms.length === 0 && !hasViolation(/^label$|form-label|select-name/)) {
      setPass('3.3.2', `Playwright: All ${domData.formControls.length} visible form control(s) have programmatic labels.`);
    }
  }

  if (!applicabilityProbe.authFormDetected) {
    setNA('3.3.8', 'Playwright: No password or sign-in form detected on this page.');
  }

  // Dragging movements (2.5.7)
  if (applicabilityProbe.draggableCount === 0) {
    setNA('2.5.7', 'Playwright: No [draggable="true"] or drag-and-drop handlers detected in the DOM.');
  }

  // Ensure no failed criterion (from axe-core OR Playwright probes) stays in passed/NA
  for (const failedSc of allFailedScSet) {
    passedCriteriaSet.delete(failedSc);
    axeInapplicableSc.delete(failedSc);
    delete criteriaNotes[failedSc];
  }

  const autoChecklistCount = Object.keys(checklistOutcomes).length;
  const totalAutomatedChecks =
    axeResults.violations.length +
    axeResults.passes.length +
    axeResults.incomplete.length +
    Object.keys(behavioralChecks).length +
    autoChecklistCount;

  return {
    meta: {
      targetLabel,
      targetUrl,
      sourceType,
      scannedAt: new Date().toISOString(),
      httpStatus: httpMeta.httpStatus,
      responseTimeMs: httpMeta.responseTimeMs,
      htmlSizeBytes: httpMeta.htmlSizeBytes,
      redirectChain: httpMeta.redirectChain,
      automatedChecksRun: totalAutomatedChecks,
      browserEngine: 'Chromium (Playwright + axe-core)',
      note:
        `Verified in real headless Chromium with axe-core, keyboard Tab traversal, focus ring & sticky overlay checks, 24px target size, W3C text spacing, 320px reflow, CSS color/background pairing (testID-025), Label in Name (2.5.3), media/form/auth/drag applicability checks (${axeInapplicableSc.size} N/A), and ${autoChecklistCount} auto-evaluated conformity checklist items.`
    },
    findings,
    inventory: {
      ...domData,
      headers: headerChecks,
      tabStops,
      ariaSnapshot
    },
    passedCriteria: Array.from(passedCriteriaSet),
    inapplicableCriteria: Array.from(axeInapplicableSc),
    criteriaNotes,
    behavioralChecks,
    keyboardChecks,
    checklistOutcomes,
    checklistNotes,
    checklistSources
  };
}

function normalizeMaxTabs(raw?: number): number {
  if (!raw || Number.isNaN(raw)) return DEFAULT_MAX_TAB_STOPS;
  return Math.max(5, Math.min(HARD_MAX_TAB_STOPS, Math.round(raw)));
}

async function launchSecureBrowser(): Promise<Browser> {
  const executablePath = findChromiumExecutable();
  if (!executablePath) {
    throw new Error(
      'Headless Chromium is not installed in this environment. Use the generated Playwright runner script to audit locally and import the JSON report.'
    );
  }
  return chromium.launch({
    executablePath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-background-networking'
    ]
  });
}

async function attachSsrfRouteGuard(context: BrowserContext): Promise<void> {
  await context.route('**/*', async (route) => {
    const reqUrl = route.request().url();
    if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:') || reqUrl === 'about:blank') {
      await route.continue();
      return;
    }
    try {
      await assertPublicUrl(reqUrl);
      await route.continue();
    } catch {
      await route.abort('blockedbyclient');
    }
  });
}

export async function runPlaywrightUrlScan(
  inputUrl: string,
  maxTabSteps?: number
): Promise<PlaywrightScanPayload> {
  if (activeScanInFlight) {
    throw new Error('Another browser scan is currently running. Please wait a few seconds and retry.');
  }

  let normalizedUrl = inputUrl.trim();
  if (!/^https?:\/\//i.test(normalizedUrl)) {
    normalizedUrl = `https://${normalizedUrl}`;
  }
  // Validate top-level target BEFORE launching browser
  const validatedUrl = await assertPublicUrl(normalizedUrl);

  activeScanInFlight = true;
  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  const startTime = Date.now();

  try {
    browser = await launchSecureBrowser();
    context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      userAgent: 'Clearcheck-Playwright-Scanner/1.0 (+public-wcag-audit)',
      javaScriptEnabled: true,
      bypassCSP: false
    });
    await attachSsrfRouteGuard(context);

    const page = await context.newPage();
    page.setDefaultTimeout(MAX_NAV_TIMEOUT_MS);

    const response = await page.goto(validatedUrl.toString(), {
      waitUntil: 'domcontentloaded',
      timeout: MAX_NAV_TIMEOUT_MS
    });

    // Brief settle for SPA hydration & CSS transitions without risking infinite SSE hangs
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
    await page.waitForTimeout(350);

    const finalUrl = page.url();
    // Re-validate final URL after any client-side/server redirects
    await assertPublicUrl(finalUrl);

    const responseHeaders = response ? await response.allHeaders() : {};
    const htmlContent = await page.content().catch(() => '');
    const hostname = new URL(finalUrl).hostname;

    return await runChecksOnLoadedPage(
      page,
      finalUrl,
      `${hostname} (Playwright)`,
      'playwright-browser',
      normalizeMaxTabs(maxTabSteps),
      {
        httpStatus: response?.status(),
        responseTimeMs: Date.now() - startTime,
        htmlSizeBytes: Buffer.byteLength(htmlContent, 'utf8'),
        headers: responseHeaders
      }
    );
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
    activeScanInFlight = false;
  }
}

export async function runPlaywrightSampleScan(
  html: string,
  sampleUrl: string,
  maxTabSteps?: number
): Promise<PlaywrightScanPayload> {
  if (activeScanInFlight) {
    throw new Error('Another browser scan is currently running. Please wait a few seconds and retry.');
  }

  activeScanInFlight = true;
  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  const startTime = Date.now();

  try {
    browser = await launchSecureBrowser();
    context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    // Strictly block all external network requests for the local fixture
    await context.route('**/*', async (route) => {
      const reqUrl = route.request().url();
      if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:') || reqUrl === 'about:blank') {
        await route.continue();
      } else {
        await route.abort('blockedbyclient');
      }
    });

    const page = await context.newPage();
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(150);

    return await runChecksOnLoadedPage(
      page,
      sampleUrl,
      'Sample Civic Transit Portal (Playwright)',
      'playwright-browser',
      normalizeMaxTabs(maxTabSteps),
      {
        httpStatus: 200,
        responseTimeMs: Date.now() - startTime,
        htmlSizeBytes: Buffer.byteLength(html, 'utf8'),
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'x-content-type-options': 'nosniff'
        }
      }
    );
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
    activeScanInFlight = false;
  }
}

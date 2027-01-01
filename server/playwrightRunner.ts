import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import type {
  AuditFinding,
  BehavioralCheckResult,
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
  behavioralChecks: Record<string, BehavioralCheckResult>;
  keyboardChecks: Record<string, KeyboardCheckRecord>;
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

  // Track axe-core verified pass / inapplicable criteria
  const failedScSet = new Set(
    findings.map((f) => f.wcagCriterion).filter((sc): sc is string => Boolean(sc))
  );
  const axePassedSc = new Set<string>();
  const axeInapplicableSc = new Set<string>();

  for (const p of axeResults.passes) {
    const sc = extractWcagScFromAxeTags(p.tags);
    if (sc && !failedScSet.has(sc)) axePassedSc.add(sc);
  }
  for (const i of axeResults.inapplicable) {
    const sc = extractWcagScFromAxeTags(i.tags);
    if (sc && !failedScSet.has(sc) && !axePassedSc.has(sc)) axeInapplicableSc.add(sc);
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

  // Merge behavioral pass criteria with axe-core pass criteria
  const passedCriteriaSet = new Set<string>(axePassedSc);
  for (const result of Object.values(behavioralChecks)) {
    if (result.status === 'pass' && !failedScSet.has(result.wcag)) {
      // Only auto-pass 2.4.1, 2.4.7, 2.4.11, 2.1.2, 1.4.10, 1.4.12, 2.5.8 (keep 1.4.4 honest as visual check needed unless failed)
      if (result.wcag !== '1.4.4') {
        passedCriteriaSet.add(result.wcag);
      }
    }
  }

  // Remove any failed criterion from passed / inapplicable sets
  for (const failedSc of failedScSet) {
    passedCriteriaSet.delete(failedSc);
    axeInapplicableSc.delete(failedSc);
  }

  const totalAutomatedChecks =
    axeResults.violations.length +
    axeResults.passes.length +
    axeResults.incomplete.length +
    Object.keys(behavioralChecks).length;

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
        'Verified in real headless Chromium with axe-core, keyboard Tab traversal, focus ring & sticky overlay checks, 24px target size, W3C text spacing injection, and 320px reflow. Screen-reader announcements (4.1.3), reading-order judgment (2.4.3), and cognitive/media checks remain honestly pending human review.'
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
    behavioralChecks,
    keyboardChecks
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

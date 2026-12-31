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
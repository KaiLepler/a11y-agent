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
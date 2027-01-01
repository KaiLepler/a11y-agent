import * as cheerio from 'cheerio';
import type { Element } from 'domhandler';
import type {
  AuditFinding,
  FormControlInstance,
  HeaderCheckItem,
  HeadingInstance,
  ImageInstance,
  LandmarkInstance,
  LinkInstance,
  PageInventory,
  ScanMetadata,
  ScanSourceType,
  Severity
} from '../src/types/audit.js';

function cleanText(raw: string | undefined | null, maxLen = 140): string {
  const normalized = String(raw || '').replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 1)}…`;
}

function buildSelector($: cheerio.CheerioAPI, el: Element): string {
  const $el = $(el);
  const tag = el.tagName?.toLowerCase() || 'element';
  const id = $el.attr('id')?.trim();
  if (id) return `${tag}#${id}`;
  const cls = $el.attr('class')?.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  if (cls && cls.length > 0) return `${tag}.${cls.join('.')}`;
  const name = $el.attr('name')?.trim();
  if (name) return `${tag}[name="${name}"]`;
  return tag;
}

function snippetOf($: cheerio.CheerioAPI, el: Element, maxLen = 140): string {
  const raw = $.html(el) || '';
  return cleanText(raw, maxLen);
}

function formatFindingId(wcag: string | null, actRule: string, slug: string): string {
  const wcagPart = wcag ? `WCAG-${wcag}` : 'BEST-PRACTICE';
  return `[${wcagPart}|${actRule}|${slug}]`;
}

function isVagueLinkText(text: string): boolean {
  const normalized = text.toLowerCase().replace(/[.,!?:;]+$/g, '').trim();
  return new Set([
    'click here',
    'here',
    'read more',
    'learn more',
    'more',
    'details',
    'link',
    'go',
    'info',
    'this',
    'continue'
  ]).has(normalized);
}

function isGenericAltText(alt: string): boolean {
  const normalized = alt.toLowerCase().trim();
  if (!normalized) return false;
  if (
    new Set([
      'image',
      'img',
      'photo',
      'picture',
      'graphic',
      'icon',
      'logo',
      'banner',
      'placeholder',
      'untitled',
      'screenshot'
    ]).has(normalized)
  ) {
    return true;
  }
  return /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(normalized);
}

function inspectHttpHeaders(
  headers: Record<string, string> | undefined,
  finalUrl: string
): { checks: HeaderCheckItem[]; findings: AuditFinding[] } {
  if (!headers || Object.keys(headers).length === 0) {
    return { checks: [], findings: [] };
  }

  const isHttps = /^https:/i.test(finalUrl);
  const headerDefs: Array<{
    key: string;
    label: string;
    pillar: HeaderCheckItem['pillar'];
    severity: Severity;
    recommendation: string;
    httpsOnly?: boolean;
  }> = [
    {
      key: 'content-security-policy',
      label: 'Content-Security-Policy',
      pillar: 'security',
      severity: 'moderate',
      recommendation: 'Define a Content-Security-Policy header to limit allowed script, style, and frame sources.'
    },
    {
      key: 'strict-transport-security',
      label: 'Strict-Transport-Security',
      pillar: 'security',
      severity: 'moderate',
      httpsOnly: true,
      recommendation: 'Add Strict-Transport-Security (e.g., max-age=31536000; includeSubDomains) on HTTPS responses.'
    },
    {
      key: 'x-content-type-options',
      label: 'X-Content-Type-Options',
      pillar: 'security',
      severity: 'minor',
      recommendation: 'Set X-Content-Type-Options: nosniff to prevent browsers from MIME-sniffing responses.'
    },
    {
      key: 'referrer-policy',
      label: 'Referrer-Policy',
      pillar: 'security',
      severity: 'minor',
      recommendation: 'Set Referrer-Policy: strict-origin-when-cross-origin to protect full path details on outbound links.'
    },
    {
      key: 'permissions-policy',
      label: 'Permissions-Policy',
      pillar: 'security',
      severity: 'minor',
      recommendation: 'Add a Permissions-Policy header restricting unused browser APIs such as camera or geolocation.'
    },
    {
      key: 'x-frame-options',
      label: 'X-Frame-Options',
      pillar: 'security',
      severity: 'minor',
      recommendation: 'Set X-Frame-Options: DENY or SAMEORIGIN (or CSP frame-ancestors) to prevent clickjacking.'
    },
    {
      key: 'cache-control',
      label: 'Cache-Control',
      pillar: 'performance',
      severity: 'minor',
      recommendation: 'Include an explicit Cache-Control header to clarify caching behavior for browsers and proxies.'
    }
  ];

  const checks: HeaderCheckItem[] = [];
  const findings: AuditFinding[] = [];

  for (const def of headerDefs) {
    if (def.httpsOnly && !isHttps) continue;
    const val = headers[def.key] || null;
    if (val) {
      checks.push({
        name: def.label,
        value: val,
        status: 'present',
        pillar: def.pillar,
        recommendation: def.recommendation
      });
    } else {
      checks.push({
        name: def.label,
        value: null,
        status: def.severity === 'moderate' ? 'warning' : 'missing',
        pillar: def.pillar,
        recommendation: def.recommendation
      });
      findings.push({
        id: formatFindingId(null, 'ACT-NA', `header-${def.key}`),
        wcagCriterion: null,
        actRuleId: 'ACT-NA',
        ruleSlug: `header-${def.key}`,
        pillar: def.pillar,
        severity: def.severity,
        title: `Missing ${def.label} HTTP header`,
        description: `The response from ${finalUrl} did not include a ${def.label} header.`,
        selector: `HTTP ${def.label}`,
        snippet: `${def.label}: (not sent)`,
        remediation: def.recommendation,
        source: 'header-check'
      });
    }
  }

  return { checks, findings };
}

export interface ScanHtmlOptions {
  html: string;
  targetUrl: string;
  targetLabel: string;
  sourceType: ScanSourceType;
  httpStatus?: number;
  responseTimeMs?: number;
  htmlSizeBytes?: number;
  headers?: Record<string, string>;
  redirectChain?: string[];
  note?: string;
}

export function scanHtmlDocument(options: ScanHtmlOptions): {
  meta: ScanMetadata;
  findings: AuditFinding[];
  inventory: PageInventory;
} {
  const $ = cheerio.load(options.html);
  const findings: AuditFinding[] = [];
  let checksRun = 0;

  // 1. Document language (WCAG 3.1.1)
  checksRun++;
  const lang = $('html').attr('lang')?.trim() || null;
  if (!lang) {
    findings.push({
      id: formatFindingId('3.1.1', 'b5c3f8', 'html-has-lang'),
      wcagCriterion: '3.1.1',
      actRuleId: 'b5c3f8',
      ruleSlug: 'html-has-lang',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Page is missing a primary lang attribute on <html>',
      description: 'Screen readers rely on the lang attribute to select accurate pronunciation rules.',
      selector: 'html',
      snippet: '<html>',
      remediation: 'Add a valid BCP 47 language code to the root element, such as <html lang="en">.',
      source: 'html-scanner'
    });
  } else if (!/^[a-z]{2,3}(-[a-zA-Z0-9]{2,8})*$/i.test(lang)) {
    findings.push({
      id: formatFindingId('3.1.1', 'bf051a', 'html-lang-valid'),
      wcagCriterion: '3.1.1',
      actRuleId: 'bf051a',
      ruleSlug: 'html-lang-valid',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Root <html> lang attribute value looks invalid',
      description: `The lang attribute "${lang}" does not match standard BCP 47 syntax.`,
      selector: 'html',
      snippet: `<html lang="${lang}">`,
      remediation: 'Replace the value with a valid language subtag like "en", "de", or "en-US".',
      source: 'html-scanner'
    });
  }

  // 2. Document title (WCAG 2.4.2)
  checksRun++;
  const title = cleanText($('head title').first().text(), 120);
  if (!title) {
    findings.push({
      id: formatFindingId('2.4.2', '2779a5', 'document-title'),
      wcagCriterion: '2.4.2',
      actRuleId: '2779a5',
      ruleSlug: 'document-title',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Document is missing a descriptive <title> element',
      description: 'Users rely on page titles in browser tabs, bookmarks, and screen-reader announcements.',
      selector: 'head > title',
      snippet: '<head> (no non-empty <title>)',
      remediation: 'Add a concise, unique <title> inside <head> describing the page and site name.',
      source: 'html-scanner'
    });
  } else if (new Set(['home', 'page', 'portal', 'document', 'untitled', 'index', 'app']).has(title.toLowerCase())) {
    findings.push({
      id: formatFindingId('2.4.2', '2779a5', 'document-title-generic'),
      wcagCriterion: '2.4.2',
      actRuleId: '2779a5',
      ruleSlug: 'document-title-generic',
      pillar: 'seo',
      severity: 'moderate',
      title: `Page <title> is too generic ("${title}")`,
      description: 'A single generic word does not clearly identify the page purpose across tabs or search results.',
      selector: 'head > title',
      snippet: `<title>${title}</title>`,
      remediation: 'Use a descriptive title pattern such as "Live Departures — Civic Transit Portal".',
      source: 'html-scanner'
    });
  }

  // 3. Viewport zoom check (WCAG 1.4.4)
  checksRun++;
  const viewport = $('meta[name="viewport"]').attr('content')?.trim() || null;
  if (!viewport) {
    findings.push({
      id: formatFindingId(null, 'ACT-NA', 'meta-viewport-missing'),
      wcagCriterion: null,
      actRuleId: 'ACT-NA',
      ruleSlug: 'meta-viewport-missing',
      pillar: 'seo',
      severity: 'moderate',
      title: 'Missing responsive viewport meta tag',
      description: 'Pages without a viewport meta tag scale poorly on mobile devices and hurt reflow.',
      selector: 'head',
      snippet: '(no <meta name="viewport">)',
      remediation: 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> inside <head>.',
      source: 'html-scanner'
    });
  } else {
    const disablesZoom = /user-scalable\s*=\s*(no|0)/i.test(viewport);
    const maxScaleMatch = viewport.match(/maximum-scale\s*=\s*([0-9.]+)/i);
    const maxScale = maxScaleMatch ? Number(maxScaleMatch[1]) : null;
    if (disablesZoom || (maxScale !== null && maxScale < 2)) {
      findings.push({
        id: formatFindingId('1.4.4', 'b4f0c3', 'meta-viewport-zoom'),
        wcagCriterion: '1.4.4',
        actRuleId: 'b4f0c3',
        ruleSlug: 'meta-viewport-zoom',
        pillar: 'accessibility',
        severity: 'critical',
        title: 'Viewport meta tag restricts pinch-to-zoom',
        description: `The viewport directive ("${viewport}") prevents low-vision users from zooming text to 200%.`,
        selector: 'meta[name="viewport"]',
        snippet: `<meta name="viewport" content="${viewport}">`,
        remediation: 'Remove user-scalable=no and any maximum-scale value below 5.',
        source: 'html-scanner'
      });
    }
  }

  // 4. SEO metadata checks
  checksRun++;
  const metaDescription = $('meta[name="description"]').attr('content')?.trim() || null;
  const canonicalUrl = $('link[rel="canonical"]').attr('href')?.trim() || null;
  const hasOgTitle = Boolean($('meta[property="og:title"]').attr('content')?.trim());

  if (!metaDescription) {
    findings.push({
      id: formatFindingId(null, 'ACT-NA', 'meta-description'),
      wcagCriterion: null,
      actRuleId: 'ACT-NA',
      ruleSlug: 'meta-description',
      pillar: 'seo',
      severity: 'minor',
      title: 'Missing meta description',
      description: 'Search engines and link previews use <meta name="description"> to summarize the page.',
      selector: 'head',
      snippet: '(no <meta name="description">)',
      remediation: 'Add a concise 1–2 sentence <meta name="description" content="..."> summarizing page content.',
      source: 'html-scanner'
    });
  }
  if (!canonicalUrl) {
    findings.push({
      id: formatFindingId(null, 'ACT-NA', 'canonical-link'),
      wcagCriterion: null,
      actRuleId: 'ACT-NA',
      ruleSlug: 'canonical-link',
      pillar: 'seo',
      severity: 'minor',
      title: 'Missing canonical link element',
      description: 'Specifying a canonical URL avoids duplicate indexing across query parameters or mirrors.',
      selector: 'head',
      snippet: '(no <link rel="canonical">)',
      remediation: 'Add <link rel="canonical" href="..."> pointing to the preferred URL of the page.',
      source: 'html-scanner'
    });
  }
  if (!hasOgTitle) {
    findings.push({
      id: formatFindingId(null, 'ACT-NA', 'og-title'),
      wcagCriterion: null,
      actRuleId: 'ACT-NA',
      ruleSlug: 'og-title',
      pillar: 'seo',
      severity: 'minor',
      title: 'Missing OpenGraph og:title tag',
      description: 'Social and messaging link previews look cleaner when OpenGraph metadata is defined.',
      selector: 'head',
      snippet: '(no <meta property="og:title">)',
      remediation: 'Add <meta property="og:title" content="..."> and <meta property="og:description" content="...">.',
      source: 'html-scanner'
    });
  }

  // 5. Landmarks & Skip Link (WCAG 2.4.1 / 1.3.1)
  checksRun++;
  const landmarkSelectors = [
    { sel: 'header, [role="banner"]', defaultRole: 'banner' },
    { sel: 'nav, [role="navigation"]', defaultRole: 'navigation' },
    { sel: 'main, [role="main"]', defaultRole: 'main' },
    { sel: 'aside, [role="complementary"]', defaultRole: 'complementary' },
    { sel: 'footer, [role="contentinfo"]', defaultRole: 'contentinfo' }
  ];
  const landmarks: LandmarkInstance[] = [];
  const seenLandmarkEls = new Set<Element>();
  for (const def of landmarkSelectors) {
    $(def.sel).each((_, el) => {
      if (el.type !== 'tag') return;
      if (seenLandmarkEls.has(el)) return;
      seenLandmarkEls.add(el);
      const $el = $(el);
      const role = ($el.attr('role') || def.defaultRole).toLowerCase();
      const labelById = $el.attr('aria-labelledby');
      const refText = labelById
        ? labelById
            .split(/\s+/)
            .map((id) =>
              $('[id]')
                .filter((__, node) => node.type === 'tag' && $(node).attr('id') === id)
                .first()
                .text()
            )
            .join(' ')
        : '';
      const label = cleanText($el.attr('aria-label') || refText, 60);
      landmarks.push({
        role,
        tagName: el.tagName.toLowerCase(),
        label,
        selector: buildSelector($, el),
        headingCount: $el.find('h1,h2,h3,h4,h5,h6').length
      });
    });
  }

  const hasMainLandmark = landmarks.some((l) => l.role === 'main');
  if (!hasMainLandmark) {
    findings.push({
      id: formatFindingId('1.3.1', 'ACT-NA', 'landmark-one-main'),
      wcagCriterion: '1.3.1',
      actRuleId: 'ACT-NA',
      ruleSlug: 'landmark-one-main',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Page does not contain a <main> landmark region',
      description: 'Assistive-technology users use landmarks to jump directly to the primary page content.',
      selector: 'body',
      snippet: '<body> (no <main> or role="main")',
      remediation: 'Wrap the primary content area in a semantic <main id="main-content"> element.',
      source: 'html-scanner'
    });
  }

  const hasSkipLink = $('a[href^="#"]').toArray().some((el) => {
    const text = $(el).text().toLowerCase();
    return text.includes('skip') || text.includes('jump to main');
  });
  if (!hasSkipLink) {
    findings.push({
      id: formatFindingId('2.4.1', 'ACT-NA', 'bypass'),
      wcagCriterion: '2.4.1',
      actRuleId: 'ACT-NA',
      ruleSlug: 'bypass',
      pillar: 'accessibility',
      severity: 'moderate',
      title: 'No skip-to-main-content bypass link detected',
      description: 'Keyboard users may have to tab through repetitive navigation links on every page load.',
      selector: 'body',
      snippet: '<body> (no skip link found)',
      remediation: 'Add a focus-visible <a href="#main-content">Skip to main content</a> link as the first focusable item.',
      source: 'html-scanner'
    });
  }

  // 6. Headings (WCAG 1.3.1 / 2.4.6)
  checksRun++;
  const headings: HeadingInstance[] = [];
  let prevLevel = 0;
  let h1Count = 0;
  $('h1, h2, h3, h4, h5, h6').each((_, el) => {
    const level = Number(el.tagName[1]);
    const text = cleanText($(el).text(), 100);
    const isEmpty = text.length === 0;
    const isSkippedLevel = prevLevel > 0 && level > prevLevel + 1;
    if (level === 1) h1Count++;
    const selector = buildSelector($, el);

    headings.push({ level, text, selector, isEmpty, isSkippedLevel });

    if (isEmpty) {
      findings.push({
        id: formatFindingId('2.4.6', 'ACT-NA', 'empty-heading'),
        wcagCriterion: '2.4.6',
        actRuleId: 'ACT-NA',
        ruleSlug: 'empty-heading',
        pillar: 'accessibility',
        severity: 'serious',
        title: `Empty <h${level}> heading element`,
        description: 'Empty heading tags appear as blank announcements in screen-reader heading lists.',
        selector,
        snippet: snippetOf($, el),
        remediation: 'Add descriptive heading text or remove the unused heading tag.',
        source: 'html-scanner'
      });
    }
    if (isSkippedLevel) {
      findings.push({
        id: formatFindingId('1.3.1', 'ACT-NA', 'heading-order'),
        wcagCriterion: '1.3.1',
        actRuleId: 'ACT-NA',
        ruleSlug: 'heading-order',
        pillar: 'accessibility',
        severity: 'moderate',
        title: `Heading level skips from <h${prevLevel}> to <h${level}>`,
        description: `The heading "${text || '(empty)'}" skips an intermediate rank, weakening document outline clarity.`,
        selector,
        snippet: snippetOf($, el),
        remediation: `Use <h${prevLevel + 1}> for this section heading and style its visual size with CSS.`,
        source: 'html-scanner'
      });
    }
    prevLevel = level;
  });

  if (h1Count === 0) {
    findings.push({
      id: formatFindingId('1.3.1', 'ACT-NA', 'page-has-heading-one'),
      wcagCriterion: '1.3.1',
      actRuleId: 'ACT-NA',
      ruleSlug: 'page-has-heading-one',
      pillar: 'accessibility',
      severity: 'moderate',
      title: 'Page is missing a primary <h1> heading',
      description: 'A top-level <h1> gives users and search engines a clear anchor for the page subject.',
      selector: 'body',
      snippet: '(no <h1> found)',
      remediation: 'Ensure the main title of the page is marked up as an <h1>.',
      source: 'html-scanner'
    });
  }

  // 7. Images (WCAG 1.1.1 + CLS sizing)
  checksRun++;
  const images: ImageInstance[] = [];
  let unsizedImages = 0;
  $('img').each((_, el) => {
    const $el = $(el);
    const src = $el.attr('src') || '(no src)';
    const altAttr = $el.attr('alt');
    const hasAltAttr = altAttr !== undefined;
    const alt = hasAltAttr ? altAttr.trim() : null;
    const ariaHidden = $el.attr('aria-hidden') === 'true';
    const role = ($el.attr('role') || '').toLowerCase();
    const isDecorative = (hasAltAttr && alt === '') || ariaHidden || role === 'presentation' || role === 'none';
    const hasDimensions = Boolean($el.attr('width') && $el.attr('height'));
    const loading = $el.attr('loading') || null;
    const selector = buildSelector($, el);
    let issue: string | null = null;

    if (!hasAltAttr && !isDecorative) {
      issue = 'Missing alt attribute';
      findings.push({
        id: formatFindingId('1.1.1', '23a2a8', 'image-alt'),
        wcagCriterion: '1.1.1',
        actRuleId: '23a2a8',
        ruleSlug: 'image-alt',
        pillar: 'accessibility',
        severity: 'critical',
        title: 'Image is missing an alt text attribute',
        description: `Without alt text, screen readers may read out the raw filename ("${cleanText(src, 48)}").`,
        selector,
        snippet: snippetOf($, el),
        remediation: 'Provide concise descriptive alt text for informative images, or alt="" for decorative images.',
        source: 'html-scanner'
      });
    } else if (hasAltAttr && alt && isGenericAltText(alt)) {
      issue = `Low-value alt text ("${alt}")`;
      findings.push({
        id: formatFindingId('1.1.1', '23a2a8', 'image-alt-generic'),
        wcagCriterion: '1.1.1',
        actRuleId: '23a2a8',
        ruleSlug: 'image-alt-generic',
        pillar: 'accessibility',
        severity: 'moderate',
        title: `Generic alt text detected ("${alt}")`,
        description: 'Placeholder labels like "image", "logo", or filenames do not convey meaningful visual information.',
        selector,
        snippet: snippetOf($, el),
        remediation: 'Replace the generic word with what the image communicates in context.',
        source: 'html-scanner'
      });
    }

    if (!hasDimensions) {
      unsizedImages++;
    }

    images.push({
      src: cleanText(src, 80),
      alt,
      isDecorative,
      hasDimensions,
      loading,
      selector,
      issue
    });
  });

  if (unsizedImages > 0) {
    findings.push({
      id: formatFindingId(null, 'ACT-NA', 'unsized-images'),
      wcagCriterion: null,
      actRuleId: 'ACT-NA',
      ruleSlug: 'unsized-images',
      pillar: 'performance',
      severity: 'moderate',
      title: `${unsizedImages} image element(s) lack explicit width and height`,
      description: 'Images without intrinsic dimensions can cause layout shift (CLS) as the page loads.',
      selector: 'img',
      snippet: `${unsizedImages} of ${images.length} <img> element(s) missing width/height`,
      remediation: 'Add explicit width and height attributes (or matching CSS aspect-ratio) to prevent layout shift.',
      source: 'html-scanner'
    });
  }

  // 8. Form Controls (WCAG 1.3.1 / 3.3.2 / 4.1.2 / 1.3.5)
  checksRun++;
  const formControls: FormControlInstance[] = [];
  const personalTokenMap: Record<string, string> = {
    email: 'email',
    phone: 'tel',
    tel: 'tel',
    fullname: 'name',
    full_name: 'name',
    firstname: 'given-name',
    lastname: 'family-name',
    address: 'street-address',
    zip: 'postal-code',
    postal: 'postal-code'
  };

  $('input, select, textarea').each((_, el) => {
    const $el = $(el);
    const tagName = el.tagName.toLowerCase();
    const type = (tagName === 'input' ? $el.attr('type') || 'text' : tagName).toLowerCase();
    if (['hidden', 'submit', 'reset', 'button', 'image'].includes(type)) return;

    const id = $el.attr('id')?.trim();
    const name = $el.attr('name')?.trim() || '';
    const ariaLabel = $el.attr('aria-label')?.trim() || '';
    const ariaLabelledBy = $el.attr('aria-labelledby')?.trim() || '';
    const titleAttr = $el.attr('title')?.trim() || '';
    const autocomplete = $el.attr('autocomplete')?.trim() || null;
    const required = $el.attr('required') !== undefined || $el.attr('aria-required') === 'true';
    const selector = buildSelector($, el);

    let label = '';
    let labelMethod = 'none';

    if (ariaLabel) {
      label = ariaLabel;
      labelMethod = 'aria-label';
    } else if (ariaLabelledBy) {
      const refText = cleanText(
        ariaLabelledBy
          .split(/\s+/)
          .map((refId) =>
            $('[id]')
              .filter((__, node) => node.type === 'tag' && $(node).attr('id') === refId)
              .first()
              .text()
          )
          .join(' '),
        80
      );
      if (refText) {
        label = refText;
        labelMethod = 'aria-labelledby';
      }
    } else if (id) {
      const explicitLabel = $('label[for]')
        .filter((__, node) => node.type === 'tag' && $(node).attr('for') === id)
        .first();
      if (explicitLabel.length > 0) {
        label = cleanText(explicitLabel.text(), 80);
        labelMethod = 'label[for]';
      }
    }
    if (!label) {
      const wrappingLabel = $el.closest('label');
      if (wrappingLabel.length > 0) {
        label = cleanText(wrappingLabel.text(), 80);
        labelMethod = 'wrapping <label>';
      }
    }
    if (!label && titleAttr) {
      label = titleAttr;
      labelMethod = 'title';
    }

    let issue: string | null = null;
    if (!label) {
      const placeholder = $el.attr('placeholder')?.trim();
      issue = placeholder ? `Relies on placeholder ("${placeholder}") instead of a label` : 'Missing programmatic label';
      findings.push({
        id: formatFindingId('3.3.2', 'e086e5', 'label'),
        wcagCriterion: '3.3.2',
        actRuleId: 'e086e5',
        ruleSlug: 'label',
        pillar: 'accessibility',
        severity: 'critical',
        title: `Form ${type} control is missing a programmatic label`,
        description: placeholder
          ? `The field only defines placeholder="${placeholder}", which disappears on typing and is not a reliable label.`
          : 'Screen readers cannot tell users what information to enter in this form control.',
        selector,
        snippet: snippetOf($, el),
        remediation: 'Associate a visible <label for="..."> element or add an accurate aria-label.',
        source: 'html-scanner'
      });
    }

    const keyCandidate = `${name} ${type}`.toLowerCase().replace(/[^a-z_]/g, '');
    const expectedAutocomplete = Object.entries(personalTokenMap).find(([k]) => keyCandidate.includes(k))?.[1];
    if (expectedAutocomplete && !autocomplete) {
      const existingNote = issue ? `${issue}; ` : '';
      issue = `${existingNote}Missing autocomplete="${expectedAutocomplete}"`;
      findings.push({
        id: formatFindingId('1.3.5', '73f2c2', 'autocomplete-valid'),
        wcagCriterion: '1.3.5',
        actRuleId: '73f2c2',
        ruleSlug: 'autocomplete-valid',
        pillar: 'accessibility',
        severity: 'minor',
        title: `Input "${name || type}" is missing an autocomplete attribute`,
        description: 'Adding standard autocomplete tokens helps browsers, password managers, and assistive tools identify field purpose.',
        selector,
        snippet: snippetOf($, el),
        remediation: `Add autocomplete="${expectedAutocomplete}" to this form field.`,
        source: 'html-scanner'
      });
    }

    if ($el.attr('autofocus') !== undefined) {
      findings.push({
        id: formatFindingId('3.2.1', 'ACT-NA', 'no-autofocus'),
        wcagCriterion: '3.2.1',
        actRuleId: 'ACT-NA',
        ruleSlug: 'no-autofocus',
        pillar: 'accessibility',
        severity: 'minor',
        title: 'Form element uses autofocus attribute',
        description: 'Unexpected initial focus movement can disorient keyboard and screen-reader users on page load.',
        selector,
        snippet: snippetOf($, el),
        remediation: 'Remove autofocus unless the page is dedicated solely to a single primary input task.',
        source: 'html-scanner'
      });
    }

    formControls.push({
      tagName,
      type,
      name,
      label,
      labelMethod,
      required,
      autocomplete,
      selector,
      issue
    });
  });

  // 9. Buttons & Interactive Controls (WCAG 4.1.2 / 2.1.1 / 2.4.3)
  checksRun++;
  $('button, [role="button"]').each((_, el) => {
    const $el = $(el);
    const text = cleanText($el.text(), 80);
    const ariaLabel = $el.attr('aria-label')?.trim() || '';
    const ariaLabelledBy = $el.attr('aria-labelledby')?.trim() || '';
    const titleAttr = $el.attr('title')?.trim() || '';
    if (!text && !ariaLabel && !ariaLabelledBy && !titleAttr) {
      findings.push({
        id: formatFindingId('4.1.2', '97a4e1', 'button-name'),
        wcagCriterion: '4.1.2',
        actRuleId: '97a4e1',
        ruleSlug: 'button-name',
        pillar: 'accessibility',
        severity: 'critical',
        title: 'Button has no accessible name',
        description: 'Icon-only buttons without text or aria-label are announced simply as "button".',
        selector: buildSelector($, el),
        snippet: snippetOf($, el),
        remediation: 'Add visible text or a descriptive aria-label (e.g., aria-label="Open search") and mark decorative icons aria-hidden="true".',
        source: 'html-scanner'
      });
    }
  });

  $('[onclick]').each((_, el) => {
    const tag = el.tagName.toLowerCase();
    const role = ($(el).attr('role') || '').toLowerCase();
    if (!['a', 'button', 'input', 'select', 'textarea', 'summary'].includes(tag) && role !== 'button' && role !== 'link') {
      findings.push({
        id: formatFindingId('2.1.1', 'ACT-NA', 'non-interactive-click'),
        wcagCriterion: '2.1.1',
        actRuleId: 'ACT-NA',
        ruleSlug: 'non-interactive-click',
        pillar: 'accessibility',
        severity: 'critical',
        title: `Non-interactive <${tag}> handles clicks without button semantics`,
        description: 'Custom clickable divs or spans cannot be activated reliably with Enter/Space by keyboard users.',
        selector: buildSelector($, el),
        snippet: snippetOf($, el),
        remediation: `Replace <${tag} onclick="..."> with a native <button type="button"> element.`,
        source: 'html-scanner'
      });
    }
  });

  $('[tabindex]').each((_, el) => {
    const raw = $(el).attr('tabindex');
    const val = Number(raw);
    if (!Number.isNaN(val) && val > 0) {
      findings.push({
        id: formatFindingId('2.4.3', 'ACT-NA', 'tabindex-positive'),
        wcagCriterion: '2.4.3',
        actRuleId: 'ACT-NA',
        ruleSlug: 'tabindex-positive',
        pillar: 'accessibility',
        severity: 'serious',
        title: `Positive tabindex="${val}" overrides natural focus order`,
        description: 'tabindex values greater than 0 force confusing tab jumps and are hard to maintain.',
        selector: buildSelector($, el),
        snippet: snippetOf($, el),
        remediation: 'Remove the positive tabindex and arrange DOM elements in the desired reading order.',
        source: 'html-scanner'
      });
    }
  });

  // 10. Links (WCAG 2.4.4 + target=_blank safety)
  checksRun++;
  const links: LinkInstance[] = [];
  $('a[href]').each((_, el) => {
    const $el = $(el);
    const href = $el.attr('href')?.trim() || '';
    const text = cleanText(
      $el.text() || $el.attr('aria-label') || $el.find('img[alt]').first().attr('alt') || '',
      80
    );
    const target = ($el.attr('target') || '').toLowerCase();
    const rel = ($el.attr('rel') || '').toLowerCase();
    const opensNewTab = target === '_blank';
    const hasNoopener = rel.includes('noopener') || rel.includes('noreferrer');
    const selector = buildSelector($, el);
    let issue: string | null = null;

    if (!text) {
      issue = 'Empty link text';
      findings.push({
        id: formatFindingId('2.4.4', 'c487ae', 'link-name'),
        wcagCriterion: '2.4.4',
        actRuleId: 'c487ae',
        ruleSlug: 'link-name',
        pillar: 'accessibility',
        severity: 'serious',
        title: 'Link is missing an accessible name',
        description: 'Empty links give screen-reader users no clue about the destination.',
        selector,
        snippet: snippetOf($, el),
        remediation: 'Add descriptive link text or aria-label explaining where the link goes.',
        source: 'html-scanner'
      });
    } else if (isVagueLinkText(text)) {
      issue = `Vague link text ("${text}")`;
      findings.push({
        id: formatFindingId('2.4.4', 'ACT-NA', 'ambiguous-link-text'),
        wcagCriterion: '2.4.4',
        actRuleId: 'ACT-NA',
        ruleSlug: 'ambiguous-link-text',
        pillar: 'accessibility',
        severity: 'moderate',
        title: `Link label is ambiguous ("${text}")`,
        description: 'Screen-reader users browsing link lists hear labels without surrounding sentence context.',
        selector,
        snippet: snippetOf($, el),
        remediation: 'Rewrite the link text to name the specific destination (e.g., "View weekend maintenance schedule").',
        source: 'html-scanner'
      });
    }

    if (opensNewTab && !hasNoopener) {
      findings.push({
        id: formatFindingId(null, 'ACT-NA', 'external-link-noopener'),
        wcagCriterion: null,
        actRuleId: 'ACT-NA',
        ruleSlug: 'external-link-noopener',
        pillar: 'best-practices',
        severity: 'moderate',
        title: 'Link opens in a new tab without rel="noopener noreferrer"',
        description: `The target="_blank" link to "${cleanText(href, 50)}" omits noopener protection.`,
        selector,
        snippet: snippetOf($, el),
        remediation: 'Add rel="noopener noreferrer" to links that use target="_blank".',
        source: 'html-scanner'
      });
    }

    links.push({
      text,
      href: cleanText(href, 90),
      opensNewTab,
      hasNoopener,
      selector,
      issue
    });
  });

  // 11. Frames, Tables, Duplicate IDs, Media, Focus Outline
  checksRun++;
  $('iframe').each((_, el) => {
    const titleAttr = $(el).attr('title')?.trim();
    if (!titleAttr) {
      findings.push({
        id: formatFindingId('4.1.2', 'cae760', 'frame-title'),
        wcagCriterion: '4.1.2',
        actRuleId: 'cae760',
        ruleSlug: 'frame-title',
        pillar: 'accessibility',
        severity: 'serious',
        title: 'Embedded <iframe> is missing a title attribute',
        description: 'Users navigating by frame need a meaningful title describing the embedded content.',
        selector: buildSelector($, el),
        snippet: snippetOf($, el),
        remediation: 'Add a descriptive title attribute (e.g., title="Transit route map").',
        source: 'html-scanner'
      });
    }
  });

  $('table').each((_, el) => {
    const $table = $(el);
    const role = ($table.attr('role') || '').toLowerCase();
    if (role === 'presentation' || role === 'none') return;
    if ($table.find('th').length === 0 && $table.find('tr').length >= 2) {
      findings.push({
        id: formatFindingId('1.3.1', 'ACT-NA', 'table-headers'),
        wcagCriterion: '1.3.1',
        actRuleId: 'ACT-NA',
        ruleSlug: 'table-headers',
        pillar: 'accessibility',
        severity: 'moderate',
        title: 'Data table is missing <th> header cells',
        description: 'Tables without <th> cells prevent screen readers from announcing column or row headers.',
        selector: buildSelector($, el),
        snippet: snippetOf($, el, 110),
        remediation: 'Use <thead> with <th scope="col"> headers for data tables (or role="presentation" for layout tables).',
        source: 'html-scanner'
      });
    }
  });

  const idCounts = new Map<string, number>();
  $('[id]').each((_, el) => {
    const id = $(el).attr('id')?.trim();
    if (id) idCounts.set(id, (idCounts.get(id) || 0) + 1);
  });
  for (const [dupId, count] of idCounts.entries()) {
    if (count > 1) {
      findings.push({
        id: formatFindingId('1.3.1', '3ea0c8', 'duplicate-id'),
        wcagCriterion: '1.3.1',
        actRuleId: '3ea0c8',
        ruleSlug: 'duplicate-id',
        pillar: 'accessibility',
        severity: 'serious',
        title: `Duplicate id="${dupId}" used ${count} times`,
        description: 'Duplicate IDs break <label for>, aria-labelledby, and aria-describedby references.',
        selector: `#${dupId}`,
        snippet: `id="${dupId}" appears ${count} times`,
        remediation: 'Make every element id unique within the rendered page.',
        source: 'html-scanner'
      });
    }
  }

  $('video').each((_, el) => {
    if ($(el).find('track[kind="captions"]').length === 0) {
      findings.push({
        id: formatFindingId('1.2.2', 'ACT-NA', 'video-caption'),
        wcagCriterion: '1.2.2',
        actRuleId: 'ACT-NA',
        ruleSlug: 'video-caption',
        pillar: 'accessibility',
        severity: 'serious',
        title: 'Video element lacks a captions <track>',
        description: 'Prerecorded video content requires synchronized captions for deaf and hard-of-hearing users.',
        selector: buildSelector($, el),
        snippet: snippetOf($, el),
        remediation: 'Add a <track kind="captions" src="..." srclang="en" label="English"> inside <video>.',
        source: 'html-scanner'
      });
    }
  });

  const styleContent = $('style').text();
  if (/outline\s*:\s*(none|0)\b/i.test(styleContent) && !/:focus-visible/i.test(styleContent)) {
    findings.push({
      id: formatFindingId('2.4.7', 'ACT-NA', 'focus-outline-removed'),
      wcagCriterion: '2.4.7',
      actRuleId: 'ACT-NA',
      ruleSlug: 'focus-outline-removed',
      pillar: 'accessibility',
      severity: 'serious',
      title: 'Inline stylesheet disables focus outline without :focus-visible fallback',
      description: 'Removing browser outlines hides which control currently has keyboard focus.',
      selector: 'style',
      snippet: 'outline: none / outline: 0 detected without :focus-visible',
      remediation: 'Keep the native outline or style a crisp high-contrast :focus-visible ring.',
      source: 'html-scanner'
    });
  }

  // 12. Performance & inline handlers
  checksRun++;
  let renderBlockingScripts = 0;
  $('head script[src]').each((_, el) => {
    const $el = $(el);
    const hasAsync = $el.attr('async') !== undefined;
    const hasDefer = $el.attr('defer') !== undefined;
    const isModule = ($el.attr('type') || '').toLowerCase() === 'module';
    if (!hasAsync && !hasDefer && !isModule) {
      renderBlockingScripts++;
    }
  });

  if (renderBlockingScripts > 0) {
    findings.push({
      id: formatFindingId(null, 'ACT-NA', 'render-blocking-scripts'),
      wcagCriterion: null,
      actRuleId: 'ACT-NA',
      ruleSlug: 'render-blocking-scripts',
      pillar: 'performance',
      severity: 'moderate',
      title: `${renderBlockingScripts} render-blocking <script> tag(s) in <head>`,
      description: 'Synchronous scripts in <head> pause HTML parsing and delay First Contentful Paint.',
      selector: 'head > script[src]',
      snippet: `${renderBlockingScripts} blocking script(s) without defer/async/module`,
      remediation: 'Add defer, async, or type="module" to non-critical scripts, or move them to the end of <body>.',
      source: 'html-scanner'
    });
  }

  const renderBlockingStyles = $('head link[rel="stylesheet"]').length;
  let inlineEventHandlers = 0;
  $('*').each((_, el) => {
    const attribs = (el as Element).attribs || {};
    for (const key of Object.keys(attribs)) {
      if (/^on[a-z]+$/i.test(key)) {
        inlineEventHandlers++;
      }
    }
  });

  if (inlineEventHandlers > 0) {
    findings.push({
      id: formatFindingId(null, 'ACT-NA', 'inline-event-handlers'),
      wcagCriterion: null,
      actRuleId: 'ACT-NA',
      ruleSlug: 'inline-event-handlers',
      pillar: 'security',
      severity: 'moderate',
      title: `${inlineEventHandlers} inline DOM event handler attribute(s) detected`,
      description: 'Inline handlers like onclick="" weaken Content-Security-Policy protection and mix behavior into markup.',
      selector: '[onclick], [onerror], ...',
      snippet: `${inlineEventHandlers} inline on* attribute(s) found`,
      remediation: 'Move event logic into external JS modules using addEventListener().',
      source: 'html-scanner'
    });
  }

  // 13. HTTP Header checks (live scans)
  const headerResult = inspectHttpHeaders(options.headers, options.targetUrl);
  checksRun += headerResult.checks.length;
  findings.push(...headerResult.findings);

  // Sort findings by severity
  const rank: Record<Severity, number> = { critical: 0, serious: 1, moderate: 2, minor: 3 };
  findings.sort((a, b) => rank[a.severity] - rank[b.severity]);

  const inventory: PageInventory = {
    title,
    lang,
    viewport,
    metaDescription,
    canonicalUrl,
    hasOgTitle,
    hasSkipLink,
    hasMainLandmark,
    renderBlockingScripts,
    renderBlockingStyles,
    inlineEventHandlers,
    headings,
    landmarks,
    images,
    formControls,
    links,
    headers: headerResult.checks
  };

  const meta: ScanMetadata = {
    targetLabel: options.targetLabel,
    targetUrl: options.targetUrl,
    sourceType: options.sourceType,
    scannedAt: new Date().toISOString(),
    httpStatus: options.httpStatus,
    responseTimeMs: options.responseTimeMs,
    htmlSizeBytes: options.htmlSizeBytes ?? Buffer.byteLength(options.html, 'utf8'),
    redirectChain: options.redirectChain,
    automatedChecksRun: checksRun,
    note: options.note
  };

  return { meta, findings, inventory };
}

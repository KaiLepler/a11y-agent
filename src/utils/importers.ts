import type {
  AuditFinding,
  AuditRecord,
  BehavioralCheckResult,
  KeyboardCheckRecord,
  PageInventory,
  Severity,
  TabStopInstance
} from '../types/audit';

function emptyInventory(title: string): PageInventory {
  return {
    title,
    lang: null,
    viewport: null,
    metaDescription: null,
    canonicalUrl: null,
    hasOgTitle: false,
    hasSkipLink: false,
    hasMainLandmark: false,
    renderBlockingScripts: 0,
    renderBlockingStyles: 0,
    inlineEventHandlers: 0,
    headings: [],
    landmarks: [],
    images: [],
    formControls: [],
    links: [],
    headers: []
  };
}

function mapImpact(impact: unknown): Severity {
  const s = String(impact || '').toLowerCase();
  if (s === 'critical') return 'critical';
  if (s === 'serious') return 'serious';
  if (s === 'minor') return 'minor';
  return 'moderate';
}

function extractWcagFromTags(tags: unknown): string | null {
  if (!Array.isArray(tags)) return null;
  for (const tag of tags) {
    const match = String(tag).match(/^wcag(\d)(\d)(\d+)$/i);
    if (match) {
      return `${match[1]}.${match[2]}.${match[3]}`;
    }
  }
  return null;
}

export interface ParsedImportResult {
  formatLabel: string;
  sourceType?: AuditRecord['meta']['sourceType'];
  browserEngine?: string;
  targetUrl: string;
  targetLabel: string;
  findings: AuditFinding[];
  inventory: PageInventory;
  passedCriteria: string[];
  inapplicableCriteria: string[];
  automatedChecksRun: number;
  note: string;
  behavioralChecks?: Record<string, BehavioralCheckResult>;
  keyboardChecks?: Record<string, KeyboardCheckRecord>;
  criteriaNotes?: Record<string, string>;
}

/**
 * Parses Clearcheck Playwright browser JSON, axe-core JSON, Lighthouse LHR JSON,
 * or W3C EARL JSON-LD reports into canonical findings & WCAG 2.2 assertion status.
 */
export function parseImportedReportJson(rawJson: string): ParsedImportResult {
  let data: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Report JSON must be an object.');
    }
    data = parsed as Record<string, unknown>;
  } catch {
    throw new Error('Could not parse JSON. Check that you uploaded a valid Clearcheck Playwright, axe-core, Lighthouse LHR, or EARL JSON file.');
  }

  // Case 0: Clearcheck Playwright Browser Audit JSON
  if (data.format === 'clearcheck-playwright-v1') {
    const targetUrl = String(data.targetUrl || 'https://playwright-audit.local/');
    const targetLabel = String(data.targetLabel || 'Playwright Browser Audit');
    const rawFindings = Array.isArray(data.findings)
      ? (data.findings as Array<Record<string, unknown>>)
      : [];
    const findings: AuditFinding[] = rawFindings.map((f) => {
      const slug = String(f.ruleSlug || 'playwright-check');
      const actId = String(f.actRuleId || 'ACT-NA');
      const sc = typeof f.wcagCriterion === 'string' ? f.wcagCriterion : null;
      return {
        id: String(f.id || `[${sc ? `WCAG-${sc}` : 'BEST-PRACTICE'}|${actId}|${slug}]`),
        wcagCriterion: sc,
        actRuleId: actId,
        ruleSlug: slug,
        pillar: 'accessibility',
        severity: mapImpact(f.severity),
        title: String(f.title || slug),
        description: String(f.description || ''),
        selector: String(f.selector || '(not specified)'),
        snippet: String(f.snippet || ''),
        remediation: String(f.remediation || 'Review and fix in the affected element.'),
        source: f.source === 'playwright-behavioral' ? 'playwright-behavioral' : 'axe-playwright'
      };
    });

    const tabStops = Array.isArray(data.tabStops) ? (data.tabStops as TabStopInstance[]) : [];
    const ariaSnapshot = typeof data.ariaSnapshot === 'string' ? data.ariaSnapshot : undefined;
    const rawBehavioral =
      data.behavioralChecks && typeof data.behavioralChecks === 'object'
        ? (data.behavioralChecks as Record<string, BehavioralCheckResult>)
        : undefined;

    const keyboardChecks: Record<string, KeyboardCheckRecord> = {};
    if (rawBehavioral) {
      for (const [id, result] of Object.entries(rawBehavioral)) {
        if (result && typeof result === 'object' && result.status) {
          keyboardChecks[id] = {
            status: result.status,
            note: `[Playwright] ${result.summary || result.label || id}`,
            source: 'playwright'
          };
        }
      }
    }

    const inventory = emptyInventory(String(data.title || targetLabel));
    inventory.lang = typeof data.lang === 'string' ? data.lang : null;
    inventory.tabStops = tabStops;
    inventory.ariaSnapshot = ariaSnapshot;

    return {
      formatLabel: 'Clearcheck Playwright Browser Report',
      sourceType: 'playwright-browser',
      browserEngine: String(data.browserEngine || 'Playwright Chromium + axe-core'),
      targetUrl,
      targetLabel,
      findings,
      inventory,
      passedCriteria: Array.isArray(data.passedCriteria)
        ? data.passedCriteria.map(String)
        : [],
      inapplicableCriteria: Array.isArray(data.inapplicableCriteria)
        ? data.inapplicableCriteria.map(String)
        : [],
      automatedChecksRun: Number(data.automatedChecksRun) || findings.length + tabStops.length,
      note: 'Imported real-browser Playwright audit (Tab stops, focus rings, sticky obscuration, target size, text spacing, 320px reflow, and axe-core). Screen-reader and cognitive checks remain honestly pending human review.',
      behavioralChecks: rawBehavioral,
      keyboardChecks,
      criteriaNotes:
        data.criteriaNotes && typeof data.criteriaNotes === 'object'
          ? (data.criteriaNotes as Record<string, string>)
          : undefined
    };
  }

  // Case 1: W3C EARL JSON-LD (@graph)
  if (Array.isArray(data['@graph'])) {
    const graph = data['@graph'] as Array<Record<string, unknown>>;
    const findings: AuditFinding[] = [];
    const passedCriteria: string[] = [];
    const inapplicableCriteria: string[] = [];
    let targetUrl = 'https://imported-earl-report.local/';
    let targetLabel = 'Imported EARL Report';

    for (const item of graph) {
      const criterionRaw = String(item.criterion || '');
      const scMatch = criterionRaw.match(/(\d+\.\d+\.\d+)/);
      const sc = scMatch ? scMatch[1] : null;
      const subject = item['earl:subject'] as Record<string, unknown> | undefined;
      if (subject?.source && typeof subject.source === 'string') {
        targetUrl = subject.source;
      }
      if (subject?.title && typeof subject.title === 'string') {
        targetLabel = subject.title;
      }

      const result = item['earl:result'] as Record<string, unknown> | undefined;
      const outcome = String(result?.outcome || '');
      if (sc && outcome === 'earl:passed') passedCriteria.push(sc);
      if (sc && outcome === 'earl:inapplicable') inapplicableCriteria.push(sc);

      const rawFindings = Array.isArray(result?.findings)
        ? (result?.findings as Array<Record<string, unknown>>)
        : [];

      for (const f of rawFindings) {
        const slug = String(f.ruleSlug || 'earl-finding');
        const actId = String(f.actRuleId || 'ACT-NA');
        const fSc = typeof f.wcagCriterion === 'string' ? f.wcagCriterion : sc;
        findings.push({
          id: String(f.id || `[${fSc ? `WCAG-${fSc}` : 'BEST-PRACTICE'}|${actId}|${slug}]`),
          wcagCriterion: fSc,
          actRuleId: actId,
          ruleSlug: slug,
          pillar: 'accessibility',
          severity: mapImpact(f.severity),
          title: String(f.message || slug),
          description: String(f.message || 'Imported from EARL JSON-LD report.'),
          selector: String(f.selector || '(not specified)'),
          snippet: String(f.selector || ''),
          remediation: 'Review the referenced element and verify the fix with keyboard and assistive technology.',
          source: 'earl-import'
        });
      }
    }

    return {
      formatLabel: 'W3C EARL JSON-LD',
      targetUrl,
      targetLabel,
      findings,
      inventory: emptyInventory(targetLabel),
      passedCriteria: Array.from(new Set(passedCriteria)),
      inapplicableCriteria: Array.from(new Set(inapplicableCriteria)),
      automatedChecksRun: graph.length,
      note: 'Imported canonical W3C EARL JSON-LD assertions. Criteria marked earl:cantTell remain Not Evaluated until reviewed.'
    };
  }

  // Case 2: Lighthouse LHR JSON
  if (data.lighthouseVersion && data.audits && typeof data.audits === 'object') {
    const audits = data.audits as Record<string, Record<string, unknown>>;
    const targetUrl = String(data.finalDisplayedUrl || data.requestedUrl || 'https://imported-lhr.local/');
    let targetLabel = 'Imported Lighthouse Report';
    try {
      targetLabel = `${new URL(targetUrl).hostname} (LHR)`;
    } catch {
      // keep default
    }

    const categories = (data.categories || {}) as Record<string, { auditRefs?: Array<{ id: string }> }>;
    const auditCategoryMap = new Map<string, AuditFinding['pillar']>();
    for (const [catKey, catVal] of Object.entries(categories)) {
      const pillar: AuditFinding['pillar'] =
        catKey === 'accessibility'
          ? 'accessibility'
          : catKey === 'performance'
            ? 'performance'
            : catKey === 'seo'
              ? 'seo'
              : 'best-practices';
      for (const ref of catVal?.auditRefs || []) {
        auditCategoryMap.set(ref.id, pillar);
      }
    }

    const findings: AuditFinding[] = [];
    let checksRun = 0;

    for (const [auditId, audit] of Object.entries(audits)) {
      if (!audit || typeof audit !== 'object') continue;
      const mode = String(audit.scoreDisplayMode || '');
      if (mode === 'notApplicable' || mode === 'manual' || mode === 'informative') continue;
      checksRun++;
      const score = typeof audit.score === 'number' ? audit.score : null;
      if (score === null || score >= 0.9) continue;

      const pillar = auditCategoryMap.get(auditId) || 'best-practices';
      const details = audit.details as { items?: Array<{ node?: { selector?: string; snippet?: string } }> } | undefined;
      const firstNode = details?.items?.[0]?.node;
      const severity: Severity = score === 0 ? 'serious' : score < 0.5 ? 'moderate' : 'minor';
      const desc = String(audit.description || audit.displayValue || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

      findings.push({
        id: `[${pillar === 'accessibility' ? 'WCAG-REVIEW' : pillar.toUpperCase()}|ACT-NA|${auditId}]`,
        wcagCriterion: null,
        actRuleId: 'ACT-NA',
        ruleSlug: auditId,
        pillar,
        severity,
        title: String(audit.title || auditId),
        description: desc || `Lighthouse reported score ${score.toFixed(2)} for ${auditId}.`,
        selector: String(firstNode?.selector || auditId),
        snippet: String(firstNode?.snippet || audit.displayValue || `score: ${score}`),
        remediation: 'Resolve the failing Lighthouse audit and re-run verification.',
        source: 'lighthouse-import'
      });
    }

    return {
      formatLabel: `Lighthouse LHR v${String(data.lighthouseVersion)}`,
      targetUrl,
      targetLabel,
      findings,
      inventory: emptyInventory(targetLabel),
      passedCriteria: [],
      inapplicableCriteria: [],
      automatedChecksRun: checksRun,
      note: `Imported from Lighthouse v${String(data.lighthouseVersion)} JSON. Automated results still require manual WCAG 2.2 verification.`
    };
  }

  // Case 3: axe-core JSON (violations / passes / inapplicable)
  if (Array.isArray(data.violations)) {
    const targetUrl = String(data.url || 'https://imported-axe-report.local/');
    let targetLabel = 'Imported axe-core Report';
    try {
      targetLabel = `${new URL(targetUrl).hostname} (axe)`;
    } catch {
      // keep default
    }

    const findings: AuditFinding[] = [];
    const passedCriteria: string[] = [];
    const inapplicableCriteria: string[] = [];

    for (const v of data.violations as Array<Record<string, unknown>>) {
      const slug = String(v.id || 'axe-rule');
      const sc = extractWcagFromTags(v.tags);
      const nodes = Array.isArray(v.nodes) ? (v.nodes as Array<Record<string, unknown>>) : [];
      const firstNode = nodes[0] || {};
      const selector = Array.isArray(firstNode.target) ? firstNode.target.join(' ') : String(firstNode.target || slug);
      const snippet = String(firstNode.html || '');

      findings.push({
        id: `[${sc ? `WCAG-${sc}` : 'BEST-PRACTICE'}|ACT-NA|${slug}]`,
        wcagCriterion: sc,
        actRuleId: 'ACT-NA',
        ruleSlug: slug,
        pillar: 'accessibility',
        severity: mapImpact(v.impact),
        title: String(v.help || slug),
        description: `${String(v.description || '')} (${nodes.length || 1} element${nodes.length === 1 ? '' : 's'})`.trim(),
        selector,
        snippet,
        remediation: String(firstNode.failureSummary || v.help || 'Review and fix the affected element.'),
        source: 'axe-import'
      });
    }

    if (Array.isArray(data.passes)) {
      for (const p of data.passes as Array<Record<string, unknown>>) {
        const sc = extractWcagFromTags(p.tags);
        if (sc) passedCriteria.push(sc);
      }
    }
    if (Array.isArray(data.inapplicable)) {
      for (const i of data.inapplicable as Array<Record<string, unknown>>) {
        const sc = extractWcagFromTags(i.tags);
        if (sc) inapplicableCriteria.push(sc);
      }
    }

    const totalChecks =
      data.violations.length +
      (Array.isArray(data.passes) ? data.passes.length : 0) +
      (Array.isArray(data.incomplete) ? data.incomplete.length : 0);

    return {
      formatLabel: 'axe-core JSON',
      targetUrl,
      targetLabel,
      findings,
      inventory: emptyInventory(targetLabel),
      passedCriteria: Array.from(new Set(passedCriteria)),
      inapplicableCriteria: Array.from(new Set(inapplicableCriteria)),
      automatedChecksRun: totalChecks,
      note: 'Imported axe-core violations and passing tags. Manual WCAG 2.2 criteria remain Not Evaluated until reviewed.'
    };
  }

  throw new Error('Unrecognized JSON format. Supported formats: axe-core JSON, Lighthouse LHR JSON, or W3C EARL JSON-LD.');
}

export function createAuditRecordFromScan(
  payload: {
    meta: AuditRecord['meta'];
    findings: AuditFinding[];
    inventory: PageInventory;
    passedCriteria?: string[];
    inapplicableCriteria?: string[];
    behavioralChecks?: Record<string, BehavioralCheckResult>;
    keyboardChecks?: Record<string, KeyboardCheckRecord>;
    checklistOutcomes?: AuditRecord['checklistOutcomes'];
    checklistNotes?: AuditRecord['checklistNotes'];
    checklistSources?: AuditRecord['checklistSources'];
    criteriaNotes?: Record<string, string>;
  },
  extras?: {
    passedCriteria?: string[];
    inapplicableCriteria?: string[];
    behavioralChecks?: Record<string, BehavioralCheckResult>;
    keyboardChecks?: Record<string, KeyboardCheckRecord>;
    checklistOutcomes?: AuditRecord['checklistOutcomes'];
    checklistNotes?: AuditRecord['checklistNotes'];
    checklistSources?: AuditRecord['checklistSources'];
    criteriaNotes?: Record<string, string>;
  }
): AuditRecord {
  const id = `audit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    meta: payload.meta,
    findings: payload.findings,
    inventory: payload.inventory,
    manualReviews: {},
    checklistOutcomes: extras?.checklistOutcomes || payload.checklistOutcomes || {},
    checklistNotes: extras?.checklistNotes || payload.checklistNotes || {},
    checklistSources: extras?.checklistSources || payload.checklistSources || {},
    keyboardChecks: extras?.keyboardChecks || payload.keyboardChecks || {},
    reportProfile: {
      productName: payload.inventory.title || payload.meta.targetLabel,
      productVersion: 'Current Audit',
      organization: '[Organization Name]',
      contactEmail: 'accessibility@example.com',
      reviewerName: '',
      enforcementAuthority: '[National Market Surveillance / Enforcement Authority]',
      feedbackUrl: payload.meta.targetUrl,
      standard: 'WCAG 2.2 Level AA'
    },
    importedPassedCriteria: extras?.passedCriteria || payload.passedCriteria || [],
    importedInapplicableCriteria:
      extras?.inapplicableCriteria || payload.inapplicableCriteria || [],
    importedCriteriaNotes: extras?.criteriaNotes || payload.criteriaNotes || {},
    behavioralChecks: extras?.behavioralChecks || payload.behavioralChecks
  };
}

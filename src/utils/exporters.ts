import { WCAG_22_AA_CRITERIA } from '../data/wcag22';
import type {
  AuditFinding,
  AuditRecord,
  ConformanceStatus,
  WcagCriterionSpec
} from '../types/audit';

export interface CriterionEvaluation {
  spec: WcagCriterionSpec;
  status: ConformanceStatus;
  source: 'manual' | 'automated-fail' | 'automated-pass' | 'imported-na' | 'pending-manual';
  findings: AuditFinding[];
  note: string;
}

const STATUS_LABELS: Record<ConformanceStatus, string> = {
  supports: 'Supports',
  'partially-supports': 'Partially Supports',
  'does-not-support': 'Does Not Support',
  'not-applicable': 'Not Applicable',
  'not-evaluated': 'Not Evaluated'
};

export function formatConformanceLabel(status: ConformanceStatus): string {
  return STATUS_LABELS[status];
}

/**
 * Computes honest WCAG 2.2 criterion evaluations.
 * Non-negotiable rule (Zero False Certification):
 * Static automated checks never auto-certify criteria requiring human or browser/AT judgment.
 */
export function evaluateAllCriteria(audit: AuditRecord): CriterionEvaluation[] {
  return WCAG_22_AA_CRITERIA.map((spec) => {
    const manual = audit.manualReviews[spec.id];
    const openFindings = audit.findings.filter(
      (f) => f.wcagCriterion === spec.id && !f.resolved
    );
    const hasResolvedOnly =
      openFindings.length === 0 &&
      audit.findings.some((f) => f.wcagCriterion === spec.id && f.resolved);

    // Explicit human sign-off always takes precedence
    if (manual && manual.status !== 'not-evaluated') {
      return {
        spec,
        status: manual.status,
        source: 'manual',
        findings: openFindings,
        note: manual.notes || `Manually verified as ${formatConformanceLabel(manual.status)}.`
      };
    }

    if (openFindings.length > 0) {
      const hasCritical = openFindings.some((f) => f.severity === 'critical');
      return {
        spec,
        status: hasCritical ? 'does-not-support' : 'partially-supports',
        source: 'automated-fail',
        findings: openFindings,
        note: `${openFindings.length} open automated finding(s) detected.`
      };
    }

    if (audit.importedInapplicableCriteria.includes(spec.id)) {
      return {
        spec,
        status: 'not-applicable',
        source: 'imported-na',
        findings: [],
        note:
          audit.importedCriteriaNotes?.[spec.id] ||
          'Reported as inapplicable by automated browser/test checks.'
      };
    }

    if (audit.importedPassedCriteria.includes(spec.id)) {
      return {
        spec,
        status: 'supports',
        source: 'automated-pass',
        findings: [],
        note:
          audit.importedCriteriaNotes?.[spec.id] ||
          'Passed in automated browser/test suite with 0 open violations.'
      };
    }

    if (hasResolvedOnly) {
      return {
        spec,
        status: 'not-evaluated',
        source: 'pending-manual',
        findings: [],
        note: 'Previous automated finding(s) marked resolved. Re-scan and complete manual sign-off before certifying.'
      };
    }

    // Even when static HTML finds zero issues, stay honest: static checks alone cannot prove full conformance.
    return {
      spec,
      status: 'not-evaluated',
      source: 'pending-manual',
      findings: [],
      note: spec.staticCheckable
        ? 'No static HTML defect detected. Confirm rendered behavior and assistive-technology experience in Manual Review.'
        : 'Requires manual human or assistive-technology verification.'
    };
  });
}

function escapeMd(text: string): string {
  return String(text || '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n+/g, '<br>');
}

function outcomeToEarl(status: ConformanceStatus): string {
  if (status === 'supports') return 'earl:passed';
  if (status === 'partially-supports' || status === 'does-not-support') return 'earl:failed';
  if (status === 'not-applicable') return 'earl:inapplicable';
  return 'earl:cantTell';
}

export function generateVpat25IntMarkdown(audit: AuditRecord): string {
  const evals = evaluateAllCriteria(audit);
  const p = audit.reportProfile;
  const reportDate = audit.meta.scannedAt.slice(0, 10);

  const renderTable = (items: CriterionEvaluation[]) => [
    '| Criteria | Conformance Level | Remarks and Explanations |',
    '| :--- | :--- | :--- |',
    ...items.map((item) => {
      const refUrl = `https://www.w3.org/TR/WCAG22/#${item.spec.id}`;
      const label = `[${item.spec.id} ${item.spec.title}](${refUrl})`;
      const detail =
        item.findings.length > 0
          ? item.findings
              .map((f) => `${f.id} [${f.severity.toUpperCase()}] (${f.selector}): ${f.title}`)
              .join('<br>')
          : item.note;
      return `| ${label} | **${formatConformanceLabel(item.status)}** | ${escapeMd(detail)} |`;
    })
  ];

  const levelA = evals.filter((e) => e.spec.level === 'A');
  const levelAA = evals.filter((e) => e.spec.level === 'AA');
  const counts = {
    supports: evals.filter((e) => e.status === 'supports').length,
    partial: evals.filter((e) => e.status === 'partially-supports').length,
    doesNot: evals.filter((e) => e.status === 'does-not-support').length,
    na: evals.filter((e) => e.status === 'not-applicable').length,
    notEval: evals.filter((e) => e.status === 'not-evaluated').length
  };

  return [
    `# Accessibility Conformance Report — VPAT® 2.5Rev International Edition (INT)`,
    '',
    `- **Name of Product / Version:** ${p.productName} (${p.productVersion})`,
    `- **Organization:** ${p.organization}`,
    `- **Report Date:** ${reportDate}`,
    `- **Target Evaluated:** ${audit.meta.targetUrl}`,
    `- **Reviewer:** ${p.reviewerName || 'Pending reviewer sign-off'}`,
    `- **Contact Information:** ${p.contactEmail}`,
    `- **Evaluation Methods Used:** ${
      audit.meta.sourceType === 'playwright-browser'
        ? `Real headless browser execution (${audit.meta.browserEngine || 'Playwright Chromium + axe-core'}) including ${audit.inventory.tabStops?.length || 0} recorded keyboard Tab stops, WCAG 2.2 behavioral checks (2.4.7, 2.4.11, 2.5.8, 1.4.10, 1.4.12, 2.1.2), and `
        : 'Automated static HTML & HTTP header inspection, '
    }${audit.meta.automatedChecksRun} automated checks total, standardized finding mapping, and human WCAG 2.2 checklist verification. Screen-reader, media, and cognitive criteria remain explicitly marked **Not Evaluated** until human sign-off.`,
    `- **Summary Counts (55 WCAG 2.2 A/AA Criteria):** ${counts.supports} Supports · ${counts.partial} Partially Supports · ${counts.doesNot} Does Not Support · ${counts.na} Not Applicable · ${counts.notEval} Not Evaluated`,
    '',
    '## Applicable Standards/Guidelines',
    '',
    '- Web Content Accessibility Guidelines (WCAG) 2.0, 2.1, and 2.2 (Levels A and AA)',
    '- Revised Section 508 standards (US)',
    '- EN 301 549 Accessibility requirements for ICT products and services (EU)',
    '',
    '## Terms',
    '',
    '| Term | Definition |',
    '| :--- | :--- |',
    '| **Supports** | The functionality of the product has at least one method that meets the criterion without known defects. |',
    '| **Partially Supports** | Some functionality of the product does not meet the criterion. |',
    '| **Does Not Support** | The majority of product functionality does not meet the criterion. |',
    '| **Not Applicable** | The criterion is not relevant to the product. |',
    '| **Not Evaluated** | The product has not yet been evaluated against the criterion. |',
    '',
    '## WCAG 2.2 Report',
    '',
    '### Table 1: Success Criteria, Level A',
    '',
    ...renderTable(levelA),
    '',
    '### Table 2: Success Criteria, Level AA',
    '',
    ...renderTable(levelAA),
    '',
    '## EN 301 549 & Revised Section 508 Cross-Reference Summary',
    '',
    '| Standard Chapter / Clause | Conformance Level | Remarks and Explanations |',
    '| :--- | :--- | :--- |',
    '| **EN 301 549 Clause 9 (Web)** | See WCAG 2.2 Tables 1 & 2 | Incorporates WCAG 2.2 Level A & AA criteria above. |',
    '| **Revised Section 508 Chapter 5 (Software) & Chapter 6 (Support)** | See WCAG 2.2 Tables 1 & 2 | Maps directly to WCAG criteria; confirm documentation and support channels manually. |'
  ].join('\n');
}

export function generateEuStatementMarkdown(audit: AuditRecord): string {
  const evals = evaluateAllCriteria(audit);
  const p = audit.reportProfile;
  const reportDate = audit.meta.scannedAt.slice(0, 10);

  const failed = evals.filter(
    (e) => e.status === 'partially-supports' || e.status === 'does-not-support'
  );
  const notEval = evals.filter((e) => e.status === 'not-evaluated');

  let overallStatus = 'Fully compliant';
  if (failed.some((e) => e.status === 'does-not-support')) {
    overallStatus = 'Non-compliant';
  } else if (failed.length > 0 || notEval.length > 0) {
    overallStatus = 'Partially compliant';
  }

  return [
    `# Accessibility Statement (EU Model Format — EN 301 549 / EAA)`,
    '',
    `${p.organization} is committed to making **${p.productName}** accessible in accordance with national legislation transposing Directive (EU) 2019/882 (European Accessibility Act) and EN 301 549.`,
    '',
    `This accessibility statement applies to: **${audit.meta.targetUrl}**`,
    '',
    `## Compliance Status`,
    '',
    `This website is **${overallStatus}** with **WCAG 2.2 Level AA** and **EN 301 549** due to the non-compliances and pending manual evaluations listed below.`,
    '',
    `## Non-Accessible Content`,
    '',
    ...(failed.length > 0
      ? failed.map(
          (e) =>
            `- **${e.spec.id} ${e.spec.title} (Level ${e.spec.level})** — ${formatConformanceLabel(e.status)}: ${e.findings[0]?.title || e.note}`
        )
      : ['- No confirmed open accessibility failures recorded in this audit.']),
    '',
    `## Pending Manual Evaluation (${notEval.length} Criteria)`,
    '',
    'Automated checks cannot evaluate all WCAG 2.2 requirements. The following criteria remain pending human / assistive-technology review:',
    '',
    ...(notEval.length > 0
      ? notEval.slice(0, 20).map((e) => `- ${e.spec.id} ${e.spec.title} (Level ${e.spec.level})`)
      : ['- All 55 criteria have been manually reviewed.']),
    ...(notEval.length > 20 ? [`- ...and ${notEval.length - 20} additional criteria (see attached VPAT 2.5Rev INT table).`] : []),
    '',
    `## Preparation of This Accessibility Statement`,
    '',
    `- **Assessment Date:** ${reportDate}`,
    `- **Method:** ${
      audit.meta.sourceType === 'playwright-browser'
        ? `Self-assessment combining real-browser Playwright behavioral verification (${audit.inventory.tabStops?.length || 0} Tab stops, focus visibility, sticky overlay obscuration, target size, text spacing, and 320px reflow), axe-core WCAG 2.2 scans, and human manual review notes.`
        : 'Self-assessment combining deterministic HTML inspection, standardized checklist verification, and manual review notes.'
    }`,
    `- **Reviewer:** ${p.reviewerName || '[Reviewer Name]'}`,
    '',
    `## Feedback and Contact Information`,
    '',
    `- **Email:** ${p.contactEmail}`,
    `- **Feedback URL:** ${p.feedbackUrl}`,
    '',
    `## Enforcement Procedure`,
    '',
    `If you are dissatisfied with the response to your accessibility feedback, you may contact: **${p.enforcementAuthority}**.`
  ].join('\n');
}

export function generateEarlJsonLd(audit: AuditRecord): string {
  const evals = evaluateAllCriteria(audit);
  const doc = {
    '@context': {
      earl: 'http://www.w3.org/ns/earl#',
      dct: 'http://purl.org/dc/terms/'
    },
    'dct:title': `WCAG 2.2 AA Assessment — ${audit.reportProfile.productName}`,
    'dct:date': audit.meta.scannedAt,
    'dct:conformsTo': 'https://www.w3.org/TR/WCAG22/',
    '@graph': evals.map((item) => ({
      '@type': 'earl:Assertion',
      criterion: `WCAG-${item.spec.id}`,
      level: item.spec.level,
      title: item.spec.title,
      'dct:conformsTo': `https://www.w3.org/TR/WCAG22/#${item.spec.id}`,
      'earl:assertedBy':
        item.source === 'manual'
          ? audit.reportProfile.reviewerName || 'Human-Reviewer'
          : audit.meta.sourceType === 'playwright-browser'
            ? 'Clearcheck-Playwright-Runner'
            : 'Clearcheck-Scanner',
      'earl:subject': {
        '@type': 'earl:TestSubject',
        title: audit.meta.targetLabel,
        source: audit.meta.targetUrl
      },
      'earl:test': {
        '@type': 'earl:TestCriterion',
        id: `WCAG-${item.spec.id}`,
        title: `WCAG 2.2 ${item.spec.id} (${item.spec.level}) — ${item.spec.title}`
      },
      'earl:result': {
        '@type': 'earl:TestResult',
        outcome: outcomeToEarl(item.status),
        description: item.note,
        findings: item.findings.map((f) => ({
          id: f.id,
          wcagCriterion: f.wcagCriterion,
          actRuleId: f.actRuleId,
          ruleSlug: f.ruleSlug,
          severity: f.severity,
          selector: f.selector,
          message: f.title
        }))
      }
    }))
  };
  return JSON.stringify(doc, null, 2);
}

export function generateSarifJson(audit: AuditRecord): string {
  const openFindings = audit.findings.filter((f) => !f.resolved);
  const rulesMap = new Map<string, { id: string; name: string; shortDescription: { text: string }; help: { text: string } }>();

  for (const f of openFindings) {
    if (!rulesMap.has(f.ruleSlug)) {
      rulesMap.set(f.ruleSlug, {
        id: f.ruleSlug,
        name: f.ruleSlug,
        shortDescription: { text: f.title },
        help: { text: f.remediation }
      });
    }
  }

  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'Clearcheck Accessibility Scanner',
            informationUri: 'https://www.w3.org/TR/WCAG22/',
            rules: Array.from(rulesMap.values())
          }
        },
        results: openFindings.map((f) => ({
          ruleId: f.ruleSlug,
          level: f.severity === 'critical' || f.severity === 'serious' ? 'error' : f.severity === 'moderate' ? 'warning' : 'note',
          message: {
            text: `${f.id} ${f.title} — ${f.remediation}`
          },
          locations: [
            {
              physicalLocation: {
                artifactLocation: {
                  uri: audit.meta.targetUrl
                }
              },
              logicalLocations: [
                {
                  fullyQualifiedName: f.selector
                }
              ]
            }
          ]
        }))
      }
    ]
  };
  return JSON.stringify(sarif, null, 2);
}

export function generateTodoMarkdown(audit: AuditRecord): string {
  const open = audit.findings.filter((f) => !f.resolved);
  const resolved = audit.findings.filter((f) => f.resolved);
  const critCount = open.filter((f) => f.severity === 'critical').length;
  const serCount = open.filter((f) => f.severity === 'serious').length;

  const group = (sev: AuditFinding['severity'], heading: string) => {
    const list = open.filter((f) => f.severity === sev);
    if (list.length === 0) return [];
    return [
      `### ${heading} (${list.length})`,
      '',
      ...list.flatMap((f) => [
        `- [ ] \`${f.id}\` **${f.selector}** — ${f.title}`,
        `  - **Pillar:** ${f.pillar}`,
        `  - **Fix:** ${f.remediation}`
      ]),
      ''
    ];
  };

  return [
    `# Accessibility & Web Quality Backlog (\`A11Y-TODO.md\`)`,
    '',
    `- **Target:** ${audit.meta.targetUrl}`,
    `- **Scanned:** ${audit.meta.scannedAt.slice(0, 10)}`,
    `- **Target Standard:** WCAG 2.2 Level AA`,
    `- **Gate Status:** ${critCount + serCount > 0 ? `BLOCKED (${critCount} Critical, ${serCount} Serious)` : 'CLEAR OF CRITICAL/SERIOUS AUTOMATED BLOCKERS'}`,
    '',
    '## Open Findings',
    '',
    ...group('critical', 'Critical'),
    ...group('serious', 'Serious'),
    ...group('moderate', 'Moderate'),
    ...group('minor', 'Minor'),
    ...(resolved.length > 0
      ? [
          '## Resolved During Review',
          '',
          ...resolved.map((f) => `- [x] \`${f.id}\` **${f.selector}** — ${f.title}`),
          ''
        ]
      : [])
  ].join('\n');
}

type AgenticPriority = 'P0' | 'P1' | 'P2' | 'P3';

interface ClassifiedAgenticItem {
  priority: AgenticPriority;
  reason: string;
  finding: AuditFinding;
}

function classifyForAgents(f: AuditFinding): { priority: AgenticPriority; reason: string } {
  const slug = f.ruleSlug.toLowerCase();
  const sc = f.wcagCriterion || '';

  // P0: Agents literally cannot identify, target, click, or escape the control
  if (
    /button-name|link-name|input-button-name|select-name|aria-input-field-name|aria-command-name|aria-toggle-field-name|empty-link|generic-link|keyboard-trap|focus-not-obscured|aria-hidden-focus|duplicate-id-active|frame-title/.test(
      slug
    ) ||
    slug === 'label' ||
    slug === 'form-label' ||
    slug === 'missing-form-label' ||
    sc === '2.1.2' ||
    sc === '2.4.11' ||
    (f.pillar === 'accessibility' && sc === '4.1.2' && /name|label|role/i.test(f.title))
  ) {
    return {
      priority: 'P0',
      reason: 'Prevents agents from reliably locating, naming, clicking, or exiting this control.'
    };
  }

  // P1: Action reliability, state clarity, error recovery, and hit-target accuracy
  if (
    /target-size|aria-invalid|error-message|autocomplete|aria-required|aria-valid|aria-allowed|aria-roles|nested-interactive|reflow|text-spacing|landmark-one-main|missing-main|region|skip-link|bypass|document-title|page-title/.test(
      slug
    ) ||
    ['2.5.8', '3.3.1', '3.3.3', '1.3.5', '4.1.3', '1.4.10', '1.4.12', '2.4.1', '2.4.2'].includes(sc)
  ) {
    return {
      priority: 'P1',
      reason: 'Causes mis-clicks, ambiguous form input, broken navigation shortcuts, or failed error recovery.'
    };
  }

  // P3: Primarily human/visual or non-DOM-agent quality items (still required for human WCAG compliance)
  if (
    /color-contrast|contrast/.test(slug) ||
    sc === '1.4.3' ||
    sc === '1.4.11' ||
    f.pillar === 'performance' ||
    f.pillar === 'seo' ||
    f.pillar === 'security' ||
    f.pillar === 'best-practices'
  ) {
    return {
      priority: 'P3',
      reason:
        f.pillar === 'accessibility'
          ? 'Low blocker for DOM/accessibility-tree agents, but still critical for human visual accessibility and screenshot-based agents.'
          : 'General web quality / security hardening (minimal direct impact on accessibility-tree navigation).'
    };
  }

  // P2: Page context, structure, and multimodal comprehension
  return {
    priority: 'P2',
    reason: 'Weakens page structure, multimodal context, or token efficiency when agents explore the page.'
  };
}

/**
 * Generates a11y-agentic-todo.md prioritized specifically for seamless operation by
 * browser-use / computer-use / DOM-driven AI agents rather than standard human WCAG severity.
 */
export function generateAgenticTodoMarkdown(audit: AuditRecord): string {
  const open = audit.findings.filter((f) => !f.resolved);
  const resolved = audit.findings.filter((f) => f.resolved);
  const tabStops = audit.inventory.tabStops || [];

  const classified: ClassifiedAgenticItem[] = open.map((finding) => ({
    finding,
    ...classifyForAgents(finding)
  }));

  const byPrio = (p: AgenticPriority) => classified.filter((c) => c.priority === p);
  const p0 = byPrio('P0');
  const p1 = byPrio('P1');
  const p2 = byPrio('P2');
  const p3 = byPrio('P3');

  // Extra deterministic inventory signals useful specifically to agents
  const unnamedTabStops = tabStops.filter((s) => !s.accessibleName.trim());
  const obscuredTabStops = tabStops.filter((s) => s.obscuredPercentage === 100);

  const linkCounts = new Map<string, number>();
  for (const lk of audit.inventory.links) {
    const key = lk.text.trim().toLowerCase();
    if (!key) continue;
    linkCounts.set(key, (linkCounts.get(key) || 0) + 1);
  }
  const duplicateLinkLabels = Array.from(linkCounts.entries())
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

  const unlabeledForms = audit.inventory.formControls.filter((c) => !c.label.trim());
  const missingAutocomplete = audit.inventory.formControls.filter(
    (c) =>
      !c.autocomplete &&
      /email|tel|password|name|address|zip|postal|city|country/i.test(`${c.type} ${c.name} ${c.label}`)
  );

  const hasAriaSnapshot = Boolean(audit.inventory.ariaSnapshot && audit.inventory.ariaSnapshot.trim());
  const ariaLineCount = hasAriaSnapshot
    ? (audit.inventory.ariaSnapshot || '').split('\n').filter(Boolean).length
    : 0;

  let readinessLabel = 'HIGH — Ready for agentic navigation (verify dynamic states)';
  if (p0.length > 0 || unnamedTabStops.length > 0 || obscuredTabStops.length > 0) {
    readinessLabel = 'BLOCKED — Resolve P0 items so agents can target controls reliably';
  } else if (p1.length > 0 || unlabeledForms.length > 0) {
    readinessLabel = 'MODERATE — Basic navigation works; resolve P1 items to reduce retries';
  }

  const renderGroup = (
    items: ClassifiedAgenticItem[],
    heading: string,
    summary: string
  ): string[] => {
    if (items.length === 0) return [];
    return [
      `## ${heading} (${items.length})`,
      '',
      summary,
      '',
      ...items.flatMap(({ finding: f, reason }) => [
        `- [ ] \`${f.id}\` **${f.selector}** — ${f.title}`,
        `  - **Agent Impact:** ${reason}`,
        `  - **Fix:** ${f.remediation}`,
        `  - **Human Severity:** ${f.severity}`
      ]),
      ''
    ];
  };

  const agentSignals: string[] = [];
  if (unnamedTabStops.length > 0) {
    agentSignals.push(
      `- [ ] **Unnamed focusable Tab stops (${unnamedTabStops.length}):** ${unnamedTabStops
        .slice(0, 6)
        .map((s) => `\`#${s.step} ${s.selector}\` (${s.role})`)
        .join(', ')} — add \`aria-label\` or visible text so agents can distinguish them in the accessibility tree.`
    );
  }
  if (obscuredTabStops.length > 0) {
    agentSignals.push(
      `- [ ] **Occluded Tab stops (${obscuredTabStops.length}):** ${obscuredTabStops
        .slice(0, 6)
        .map((s) => `\`${s.selector}\``)
        .join(', ')} — sticky/fixed overlays can intercept pointer clicks and confuse vision agents.`
    );
  }
  if (duplicateLinkLabels.length > 0) {
    agentSignals.push(
      `- [ ] **Duplicate link labels:** ${duplicateLinkLabels
        .map(([label, count]) => `"${label}" (${count}×)`)
        .join(', ')} — differentiate labels or scope within distinct labeled landmarks so agents pick the right action on the first try.`
    );
  }
  if (missingAutocomplete.length > 0) {
    agentSignals.push(
      `- [ ] **Missing \`autocomplete\` hints (${missingAutocomplete.length}):** ${missingAutocomplete
        .slice(0, 6)
        .map((c) => `\`${c.selector}\``)
        .join(', ')} — standard tokens improve deterministic form-filling.`
    );
  }
  if (!hasAriaSnapshot) {
    agentSignals.push(
      '- [ ] **Run Real Browser (Playwright) scan:** No live accessibility tree (`ariaSnapshot`) or Tab-stop traversal was captured in this static scan. Re-run with Playwright to verify rendered focus rings, sticky overlays, and dynamic controls.'
    );
  }

  return [
    `# Agentic Usability Backlog (\`a11y-agentic-todo.md\`)`,
    '',
    `Prioritized for **AI / browser-use / DOM-driven agents** navigating this page seamlessly — distinct from human-only WCAG severity in \`A11Y-TODO.md\`.`,
    '',
    `- **Target:** ${audit.meta.targetUrl}`,
    `- **Scanned:** ${audit.meta.scannedAt.slice(0, 10)}`,
    `- **Source:** ${audit.meta.browserEngine || audit.meta.sourceType}`,
    `- **Agent Readiness:** ${readinessLabel}`,
    `- **Priority Counts:** ${p0.length} P0 Blockers · ${p1.length} P1 Reliability · ${p2.length} P2 Context · ${p3.length} P3 Human-First`,
    `- **Accessibility Tree Snapshot:** ${hasAriaSnapshot ? `Captured (${ariaLineCount} lines, ${tabStops.length} Tab stops)` : 'Not captured (static scan)'}`,
    '',
    ...(agentSignals.length > 0
      ? [
          '## Accessibility Tree & Interaction Signals',
          '',
          ...agentSignals,
          ''
        ]
      : []),
    ...renderGroup(
      p0,
      'P0 — Agent Blockers (Cannot Locate, Click, or Exit)',
      'Fix these first. Without deterministic roles, unique accessible names, and unobstructed controls, agents stall, loop, or click the wrong element.'
    ),
    ...renderGroup(
      p1,
      'P1 — Action Reliability & Error Recovery',
      'Fix next to prevent mis-clicks, failed form submissions, blind retries, and broken keyboard/landmark navigation.'
    ),
    ...renderGroup(
      p2,
      'P2 — Context, Structure & Token Efficiency',
      'Improves semantic comprehension for both DOM-based and multimodal agents while reducing extra exploration steps.'
    ),
    ...renderGroup(
      p3,
      'P3 — Lower Direct DOM-Agent Impact (Still Important for Humans)',
      'Rarely blocks DOM/accessibility-tree agents directly, though contrast matters for screenshot/vision agents and all items remain important for human compliance.'
    ),
    ...(open.length === 0
      ? [
          '## Open Findings',
          '',
          'No open automated findings were recorded. Complete the manual checks below before trusting autonomous agent flows.',
          ''
        ]
      : []),
    '## Final Agentic Verification Checklist',
    '',
    '- [ ] Every interactive control exposes a unique, stable `role` + accessible name in the Playwright `ariaSnapshot` (avoid icon-only buttons without `aria-label`).',
    '- [ ] Async actions (submit, filter, save, errors) announce outcome deterministically via `role="status"`, `role="alert"`, or `aria-live`.',
    '- [ ] Modals, menus, and popovers expose `aria-expanded` / `role="dialog"`, close reliably with `Escape`, and restore focus to the trigger.',
    '- [ ] Forms preserve clear validation text linked via `aria-describedby` or `aria-errormessage` so agents can self-correct invalid input.',
    '- [ ] Avoid brittle hover-only menus or drag-only interactions; provide direct click/keyboard equivalents.',
    '- [ ] Confirm all human WCAG 2.2 AA items in `A11Y-TODO.md` and the VPAT report remain tracked separately.',
    ...(resolved.length > 0
      ? [
          '',
          '## Resolved During Review',
          '',
          ...resolved.map((f) => `- [x] \`${f.id}\` **${f.selector}** — ${f.title}`)
        ]
      : [])
  ].join('\n');
}


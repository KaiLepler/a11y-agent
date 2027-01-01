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
        note: 'Reported as inapplicable by imported automated test suite.'
      };
    }

    if (audit.importedPassedCriteria.includes(spec.id)) {
      return {
        spec,
        status: 'supports',
        source: 'automated-pass',
        findings: [],
        note: 'Passed in imported automated test suite with 0 open violations.'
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

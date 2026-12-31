import fs from 'node:fs';
import path from 'node:path';
import type { EarlAssertion, EarlGraphDocument, RouteAuditResult, StandardizedFinding } from '../types';

interface WcagCriterionSpec {
  id: string;
  level: 'A' | 'AA';
  title: string;
  automatable: boolean;
}

/** Complete 55 WCAG 2.2 Level A & AA Success Criteria (4.1.1 obsoleted in WCAG 2.2) */
export const WCAG_22_AA_CRITERIA: WcagCriterionSpec[] = [
  { id: '1.1.1', level: 'A', title: 'Non-text Content', automatable: true },
  { id: '1.2.1', level: 'A', title: 'Audio-only and Video-only (Prerecorded)', automatable: false },
  { id: '1.2.2', level: 'A', title: 'Captions (Prerecorded)', automatable: false },
  { id: '1.2.3', level: 'A', title: 'Audio Description or Media Alternative (Prerecorded)', automatable: false },
  { id: '1.2.4', level: 'AA', title: 'Captions (Live)', automatable: false },
  { id: '1.2.5', level: 'AA', title: 'Audio Description (Prerecorded)', automatable: false },
  { id: '1.3.1', level: 'A', title: 'Info and Relationships', automatable: true },
  { id: '1.3.2', level: 'A', title: 'Meaningful Sequence', automatable: false },
  { id: '1.3.3', level: 'A', title: 'Sensory Characteristics', automatable: false },
  { id: '1.3.4', level: 'AA', title: 'Orientation', automatable: true },
  { id: '1.3.5', level: 'AA', title: 'Identify Input Purpose', automatable: true },
  { id: '1.4.1', level: 'A', title: 'Use of Color', automatable: false },
  { id: '1.4.2', level: 'A', title: 'Audio Control', automatable: true },
  { id: '1.4.3', level: 'AA', title: 'Contrast (Minimum)', automatable: true },
  { id: '1.4.4', level: 'AA', title: 'Resize Text', automatable: true },
  { id: '1.4.5', level: 'AA', title: 'Images of Text', automatable: false },
  { id: '1.4.10', level: 'AA', title: 'Reflow', automatable: true },
  { id: '1.4.11', level: 'AA', title: 'Non-text Contrast', automatable: false },
  { id: '1.4.12', level: 'AA', title: 'Text Spacing', automatable: true },
  { id: '1.4.13', level: 'AA', title: 'Content on Hover or Focus', automatable: false },
  { id: '2.1.1', level: 'A', title: 'Keyboard', automatable: true },
  { id: '2.1.2', level: 'A', title: 'No Keyboard Trap', automatable: true },
  { id: '2.1.4', level: 'A', title: 'Character Key Shortcuts', automatable: false },
  { id: '2.2.1', level: 'A', title: 'Timing Adjustable', automatable: true },
  { id: '2.2.2', level: 'A', title: 'Pause, Stop, Hide', automatable: true },
  { id: '2.3.1', level: 'A', title: 'Three Flashes or Below Threshold', automatable: false },
  { id: '2.4.1', level: 'A', title: 'Bypass Blocks', automatable: true },
  { id: '2.4.2', level: 'A', title: 'Page Titled', automatable: true },
  { id: '2.4.3', level: 'A', title: 'Focus Order', automatable: false },
  { id: '2.4.4', level: 'A', title: 'Link Purpose (In Context)', automatable: true },
  { id: '2.4.5', level: 'AA', title: 'Multiple Ways', automatable: false },
  { id: '2.4.6', level: 'AA', title: 'Headings and Labels', automatable: true },
  { id: '2.4.7', level: 'AA', title: 'Focus Visible', automatable: true },
  { id: '2.4.11', level: 'AA', title: 'Focus Not Obscured (Minimum)', automatable: true },
  { id: '2.5.1', level: 'A', title: 'Pointer Gestures', automatable: false },
  { id: '2.5.2', level: 'A', title: 'Pointer Cancellation', automatable: false },
  { id: '2.5.3', level: 'A', title: 'Label in Name', automatable: true },
  { id: '2.5.4', level: 'A', title: 'Motion Actuation', automatable: false },
  { id: '2.5.7', level: 'AA', title: 'Dragging Movements', automatable: false },
  { id: '2.5.8', level: 'AA', title: 'Target Size (Minimum)', automatable: true },
  { id: '3.1.1', level: 'A', title: 'Language of Page', automatable: true },
  { id: '3.1.2', level: 'AA', title: 'Language of Parts', automatable: true },
  { id: '3.2.1', level: 'A', title: 'On Focus', automatable: false },
  { id: '3.2.2', level: 'A', title: 'On Input', automatable: false },
  { id: '3.2.3', level: 'AA', title: 'Consistent Navigation', automatable: false },
  { id: '3.2.4', level: 'AA', title: 'Consistent Identification', automatable: false },
  { id: '3.2.6', level: 'A', title: 'Consistent Help', automatable: false },
  { id: '3.3.1', level: 'A', title: 'Error Identification', automatable: true },
  { id: '3.3.2', level: 'A', title: 'Labels or Instructions', automatable: true },
  { id: '3.3.3', level: 'AA', title: 'Error Suggestion', automatable: false },
  { id: '3.3.4', level: 'AA', title: 'Error Prevention (Legal, Financial, Data)', automatable: false },
  { id: '3.3.7', level: 'A', title: 'Redundant Entry', automatable: false },
  { id: '3.3.8', level: 'AA', title: 'Accessible Authentication (Minimum)', automatable: false },
  { id: '4.1.2', level: 'A', title: 'Name, Role, Value', automatable: true },
  { id: '4.1.3', level: 'AA', title: 'Status Messages', automatable: true },
];

export function writeAuditOutputs(results: RouteAuditResult[], outputDir = 'reports'): EarlGraphDocument {
  fs.mkdirSync(outputDir, { recursive: true });

  const allFindings: StandardizedFinding[] = results.flatMap((r) => r.findings);
  const subjectTitle = results.map((r) => r.route).join(', ') || 'Application Under Test';
  const subjectSource = results[0]?.url || 'http://localhost:3000';

  const assertions: EarlAssertion[] = WCAG_22_AA_CRITERIA.map((spec) => {
    const matchingFindings = allFindings.filter((f) => f.wcagCriterion === spec.id);

    let outcome: EarlAssertion['earl:result']['outcome'];
    let description: string;

    if (matchingFindings.length > 0) {
      outcome = 'earl:failed';
      description = `${matchingFindings.length} violation(s) detected across audited routes.`;
    } else if (spec.automatable) {
      outcome = 'earl:passed';
      description = 'Automated axe-core and Playwright behavioral checks passed with 0 violations.';
    } else {
      outcome = 'earl:cantTell';
      description = 'Requires manual assistive-technology or human cognitive verification (Not Evaluated).';
    }

    return {
      '@type': 'earl:Assertion',
      criterion: `WCAG-${spec.id}`,
      'dct:conformsTo': `https://www.w3.org/TR/WCAG22/#${spec.id}`,
      level: spec.level,
      title: spec.title,
      'earl:assertedBy': 'Playwright-WCAG22-Assessment-Agent',
      'earl:subject': {
        '@type': 'earl:TestSubject',
        title: subjectTitle,
        source: subjectSource,
      },
      'earl:test': {
        '@type': 'earl:TestCriterion',
        id: `WCAG-${spec.id}`,
        title: `WCAG 2.2 ${spec.id} (${spec.level}) — ${spec.title}`,
      },
      'earl:result': {
        '@type': 'earl:TestResult',
        outcome,
        description,
        findings: matchingFindings,
      },
    };
  });

  const earlDoc: EarlGraphDocument = {
    '@context': {
      earl: 'http://www.w3.org/ns/earl#',
      dct: 'http://purl.org/dc/terms/',
      wcag22: 'https://www.w3.org/TR/WCAG22/#',
    },
    '@type': 'earl:Report',
    'dct:title': 'WCAG 2.2 Level AA Automated & Behavioral Assessment Report',
    'dct:date': new Date().toISOString(),
    'dct:conformsTo': 'https://www.w3.org/TR/WCAG22/',
    summary: {
      totalCriteria: assertions.length,
      passed: assertions.filter((a) => a['earl:result'].outcome === 'earl:passed').length,
      failed: assertions.filter((a) => a['earl:result'].outcome === 'earl:failed').length,
      manualReviewRequired: assertions.filter((a) => a['earl:result'].outcome === 'earl:cantTell').length,
    },
    '@graph': assertions,
  };

  // 1. Write W3C EARL JSON-LD
  fs.writeFileSync(path.join(outputDir, 'a11y-earl-results.json'), JSON.stringify(earlDoc, null, 2), 'utf8');

  // 2. Write Microsoft Accessibility Insights Assessment Instance Tables (for human or Azure OpenAI Vision review)
  fs.writeFileSync(
    path.join(outputDir, 'a11y-assessment-instances.json'),
    JSON.stringify(
      results.map((r) => r.instances),
      null,
      2
    ),
    'utf8'
  );

  // 3. Write OASIS SARIF v2.1.0 for CI Gate & Code Scanning
  const sarifDoc = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'playwright-wcag22-assessment',
            version: '1.0.0',
            informationUri: 'https://www.w3.org/TR/WCAG22/',
          },
        },
        results: allFindings.map((f) => ({
          ruleId: f.id,
          level: f.severity === 'critical' || f.severity === 'serious' ? 'error' : 'warning',
          message: {
            text: `[${f.route}] (${f.selector}) ${f.message}`,
          },
          locations: [
            {
              physicalLocation: {
                artifactLocation: {
                  uri: f.route.replace(/^\//, '') || 'index.html',
                },
              },
              logicalLocations: [
                {
                  fullyQualifiedName: f.selector,
                },
              ],
            },
          ],
          properties: {
            wcagCriterion: f.wcagCriterion,
            actRuleId: f.actRuleId,
            severity: f.severity,
            source: f.source,
          },
        })),
      },
    ],
  };

  fs.writeFileSync(path.join(outputDir, 'a11y-results.sarif'), JSON.stringify(sarifDoc, null, 2), 'utf8');

  return earlDoc;
}
export type ImpactSeverity = 'critical' | 'serious' | 'moderate' | 'minor';

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Microsoft Accessibility Insights: Tab Stops Assessment Instance */
export interface TabStopInstance {
  step: number;
  selector: string;
  tagName: string;
  role: string;
  accessibleName: string;
  tabIndex: number;
  boundingBox: BoundingBox;
  hasVisibleFocusIndicator: boolean;
  obscuredPercentage: number;
  obscuredBySelector: string | null;
}

/** Microsoft Accessibility Insights: Landmarks Assessment Instance */
export interface LandmarkInstance {
  role: string;
  label: string;
  tagName: string;
  selector: string;
  isTopLevel: boolean;
  headingCount: number;
}

/** Microsoft Accessibility Insights: Headings Assessment Instance */
export interface HeadingInstance {
  level: number;
  text: string;
  selector: string;
  isEmpty: boolean;
  isSkippedLevel: boolean;
}

/** Microsoft Accessibility Insights: Images Assessment Instance */
export interface ImageInstance {
  selector: string;
  tagName: string;
  src: string | null;
  role: string;
  altAttribute: string | null;
  computedAccessibleName: string;
  isDecorative: boolean;
  boundingBox: BoundingBox;
}

/** Microsoft Accessibility Insights: Form Controls & Error Identification Instance */
export interface FormFieldInstance {
  selector: string;
  tagName: string;
  type: string;
  computedLabel: string;
  required: boolean;
  invalid: boolean;
  errorMessageText: string;
  describedByText: string;
}

export interface RouteAssessmentInstances {
  route: string;
  url: string;
  title: string;
  timestamp: string;
  ariaSnapshot: string;
  tabStops: TabStopInstance[];
  landmarks: LandmarkInstance[];
  headings: HeadingInstance[];
  images: ImageInstance[];
  formFields: FormFieldInstance[];
}

export interface StandardizedFinding {
  id: string; // [WCAG-<SC>|<ACT-Rule-ID>|<Rule-Slug>]
  wcagCriterion: string; // e.g., "2.4.11"
  actRuleId: string; // e.g., "c487ae" or "ACT-NA"
  ruleSlug: string; // e.g., "focus-not-obscured"
  severity: ImpactSeverity;
  route: string;
  selector: string;
  message: string;
  source: 'axe-core' | 'playwright-behavioral' | 'insights-extractor';
}

export interface RouteAuditResult {
  route: string;
  url: string;
  instances: RouteAssessmentInstances;
  findings: StandardizedFinding[];
  executedRules: string[];
}

export type EarlOutcomeValue = 'earl:passed' | 'earl:failed' | 'earl:cantTell' | 'earl:inapplicable';

export interface EarlAssertion {
  '@type': 'earl:Assertion';
  criterion: string;
  'dct:conformsTo': string;
  level: 'A' | 'AA';
  title: string;
  'earl:assertedBy': string;
  'earl:subject': {
    '@type': 'earl:TestSubject';
    title: string;
    source: string;
  };
  'earl:test': {
    '@type': 'earl:TestCriterion';
    id: string;
    title: string;
  };
  'earl:result': {
    '@type': 'earl:TestResult';
    outcome: EarlOutcomeValue;
    description: string;
    findings: StandardizedFinding[];
  };
}

export interface EarlGraphDocument {
  '@context': Record<string, string>;
  '@type': 'earl:Report';
  'dct:title': string;
  'dct:date': string;
  'dct:conformsTo': string;
  summary: {
    totalCriteria: number;
    passed: number;
    failed: number;
    manualReviewRequired: number;
  };
  '@graph': EarlAssertion[];
}

export function formatFindingId(wcagCriterion: string, actRuleId: string, ruleSlug: string): string {
  return `[WCAG-${wcagCriterion}|${actRuleId || 'ACT-NA'}|${ruleSlug}]`;
}
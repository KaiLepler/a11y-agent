export type Severity = 'critical' | 'serious' | 'moderate' | 'minor';
export type AuditPillar = 'accessibility' | 'performance' | 'seo' | 'best-practices' | 'security';
export type ScanSourceType =
  | 'live-url'
  | 'html-upload'
  | 'report-import'
  | 'playwright-browser'
  | 'sample';

export type ConformanceStatus =
  | 'supports'
  | 'partially-supports'
  | 'does-not-support'
  | 'not-applicable'
  | 'not-evaluated';

export type ChecklistOutcome = 'pending' | 'pass' | 'fail' | 'na';

export interface AuditFinding {
  id: string; // [WCAG-<SC>|<ACT-Rule-ID>|<Rule-Slug>]
  wcagCriterion: string | null; // e.g., "1.1.1" or null for non-WCAG checks
  actRuleId: string; // e.g., "23a2a8" or "ACT-NA"
  ruleSlug: string; // e.g., "image-alt"
  pillar: AuditPillar;
  severity: Severity;
  title: string;
  description: string;
  selector: string;
  snippet: string;
  remediation: string;
  source:
    | 'html-scanner'
    | 'header-check'
    | 'axe-import'
    | 'lighthouse-import'
    | 'earl-import'
    | 'axe-playwright'
    | 'playwright-behavioral';
  resolved?: boolean;
}

export interface HeadingInstance {
  level: number;
  text: string;
  selector: string;
  isEmpty: boolean;
  isSkippedLevel: boolean;
}

export interface LandmarkInstance {
  role: string;
  tagName: string;
  label: string;
  selector: string;
  headingCount: number;
}

export interface ImageInstance {
  src: string;
  alt: string | null;
  isDecorative: boolean;
  hasDimensions: boolean;
  loading: string | null;
  selector: string;
  issue: string | null;
}

export interface FormControlInstance {
  tagName: string;
  type: string;
  name: string;
  label: string;
  labelMethod: string;
  required: boolean;
  autocomplete: string | null;
  selector: string;
  issue: string | null;
}

export interface LinkInstance {
  text: string;
  href: string;
  opensNewTab: boolean;
  hasNoopener: boolean;
  selector: string;
  issue: string | null;
}

export interface HeaderCheckItem {
  name: string;
  value: string | null;
  status: 'present' | 'missing' | 'warning';
  pillar: 'security' | 'performance' | 'best-practices';
  recommendation: string;
}

export interface TabStopInstance {
  step: number;
  selector: string;
  tagName: string;
  role: string;
  accessibleName: string;
  tabIndex: number;
  boundingBox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  hasVisibleFocusIndicator: boolean;
  obscuredPercentage: number;
  obscuredBySelector: string | null;
}

export interface BehavioralCheckResult {
  id: string;
  wcag: string;
  label: string;
  status: 'pass' | 'fail' | 'na';
  summary: string;
  evidenceCount?: number;
}

export interface PageInventory {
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
  headers: HeaderCheckItem[];
  tabStops?: TabStopInstance[];
  ariaSnapshot?: string;
}

export interface ScanMetadata {
  targetLabel: string;
  targetUrl: string;
  sourceType: ScanSourceType;
  scannedAt: string;
  httpStatus?: number;
  responseTimeMs?: number;
  htmlSizeBytes?: number;
  redirectChain?: string[];
  automatedChecksRun: number;
  browserEngine?: string;
  note?: string;
}

export interface ManualCriterionReview {
  status: ConformanceStatus;
  notes: string;
  updatedAt: string;
}

export interface ChecklistItem {
  id: string;
  theme: string;
  title: string;
  wcagRefs: string[];
  wcagRaw: string[];
  priority: string;
  goodPractice: boolean;
  verifierSteps: string[];
  exceptions: string[];
  moreInfo: string;
}

export interface ReportProfile {
  productName: string;
  productVersion: string;
  organization: string;
  contactEmail: string;
  reviewerName: string;
  enforcementAuthority: string;
  feedbackUrl: string;
  standard: 'WCAG 2.2 Level AA';
}

export interface KeyboardCheckItem {
  id: string;
  label: string;
  wcag: string;
  description: string;
  status: ChecklistOutcome;
  note: string;
}

export interface KeyboardCheckRecord {
  status: ChecklistOutcome;
  note: string;
  source?: 'manual' | 'playwright';
}

export interface AuditRecord {
  id: string;
  meta: ScanMetadata;
  findings: AuditFinding[];
  inventory: PageInventory;
  /** Manual human overrides keyed by WCAG criterion number (e.g., "2.4.11") */
  manualReviews: Record<string, ManualCriterionReview>;
  /** Granular checklist outcomes from conformityChecklist.json keyed by item ID */
  checklistOutcomes: Record<string, ChecklistOutcome>;
  /** Evidence notes for checklist items (populated by Playwright or reviewer) */
  checklistNotes?: Record<string, string>;
  /** Source tag for each checklist item outcome */
  checklistSources?: Record<string, 'playwright' | 'manual'>;
  /** Interactive keyboard verification log */
  keyboardChecks: Record<string, KeyboardCheckRecord>;
  /** Report export profile metadata */
  reportProfile: ReportProfile;
  /** Criteria explicitly verified as passed or inapplicable by automated/Playwright checks */
  importedPassedCriteria: string[];
  importedInapplicableCriteria: string[];
  /** Human-readable rationale per criterion from Playwright/imported checks */
  importedCriteriaNotes?: Record<string, string>;
  /** Real-browser behavioral check summaries keyed by check ID */
  behavioralChecks?: Record<string, BehavioralCheckResult>;
  /** Optional Gemini semantic pre-evaluation metadata */
  aiReviewMeta?: AiReviewMeta;
  /** Optional AI verdicts per WCAG criterion ID (advisory until accepted by human) */
  aiVerdicts?: Record<string, AiCriterionVerdict>;
  /** Optional AI verdicts per conformity checklist item ID (advisory until accepted by human) */
  aiChecklistVerdicts?: Record<string, AiChecklistVerdict>;
}

export type AiCriterionVerdictStatus =
  | 'likely-supports'
  | 'likely-issue'
  | 'likely-na'
  | 'needs-human';

export type AiChecklistVerdictStatus = 'pass' | 'fail' | 'na' | 'needs-human';

export type AiConfidence = 'high' | 'medium' | 'low';

export interface AiCriterionVerdict {
  id: string;
  verdict: AiCriterionVerdictStatus;
  confidence: AiConfidence;
  rationale: string;
}

export interface AiChecklistVerdict {
  id: string;
  verdict: AiChecklistVerdictStatus;
  confidence: AiConfidence;
  rationale: string;
}

export interface AiReviewMeta {
  model: string;
  evaluatedAt: string;
  summary: string;
}

export type AppStep = 'scan' | 'findings' | 'manual' | 'export';

export interface WcagCriterionSpec {
  id: string;
  level: 'A' | 'AA';
  title: string;
  principle: 'Perceivable' | 'Operable' | 'Understandable' | 'Robust';
  staticCheckable: boolean;
  wcag22New?: boolean;
  description: string;
}

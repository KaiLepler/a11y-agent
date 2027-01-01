import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronDown, ChevronUp, ExternalLink, Loader2, Sparkles } from 'lucide-react';
import conformityData from '../data/conformityChecklist.json';
import {
  getChecklistAutomationMeta,
  type ChecklistAutomationTier
} from '../data/checklistAutomation';
import { DEFAULT_KEYBOARD_CHECKS } from '../data/wcag22';
import type {
  AiChecklistVerdict,
  AiCriterionVerdict,
  AiCriterionVerdictStatus,
  AiReviewMeta,
  AuditRecord,
  ChecklistItem,
  ChecklistOutcome,
  ConformanceStatus
} from '../types/audit';
import { evaluateAllCriteria, formatConformanceLabel } from '../utils/exporters';

const CHECKLIST_ITEMS = conformityData as ChecklistItem[];

type ReviewTab = 'wcag' | 'keyboard' | 'checklist';

interface ManualReviewStepProps {
  audit: AuditRecord;
  aiReviewAvailable: boolean;
  aiModel: string;
  onUpdateManualReview: (criterionId: string, status: ConformanceStatus, notes: string) => void;
  onUpdateKeyboardCheck: (checkId: string, status: ChecklistOutcome, note: string) => void;
  onUpdateChecklistOutcome: (itemId: string, outcome: ChecklistOutcome) => void;
  onSaveAiReview: (
    meta: AiReviewMeta,
    criteriaVerdicts: Record<string, AiCriterionVerdict>,
    checklistVerdicts: Record<string, AiChecklistVerdict>
  ) => void;
  onAcceptHighConfidenceAi: (
    nextManualReviews: AuditRecord['manualReviews'],
    nextChecklistOutcomes: AuditRecord['checklistOutcomes'],
    nextChecklistSources: Record<string, 'playwright' | 'manual'>,
    nextChecklistNotes: Record<string, string>
  ) => void;
  onGoExport: () => void;
}

const AI_CRITERION_LABEL: Record<AiCriterionVerdictStatus, string> = {
  'likely-supports': 'Likely Supports',
  'likely-issue': 'Likely Issue',
  'likely-na': 'Likely N/A',
  'needs-human': 'Needs Human'
};

const AI_CRITERION_CLASS: Record<AiCriterionVerdictStatus, string> = {
  'likely-supports': 'text-emerald-700 dark:text-emerald-400',
  'likely-issue': 'text-red-700 dark:text-red-400',
  'likely-na': 'text-slate-600 dark:text-slate-300',
  'needs-human': 'text-amber-700 dark:text-amber-400'
};

const AI_CHECKLIST_LABEL: Record<AiChecklistVerdict['verdict'], string> = {
  pass: 'Likely Pass',
  fail: 'Likely Fail',
  na: 'Likely N/A',
  'needs-human': 'Needs Human'
};

const AI_CHECKLIST_CLASS: Record<AiChecklistVerdict['verdict'], string> = {
  pass: 'text-emerald-700 dark:text-emerald-400',
  fail: 'text-red-700 dark:text-red-400',
  na: 'text-slate-600 dark:text-slate-300',
  'needs-human': 'text-amber-700 dark:text-amber-400'
};

function mapAiCriterionToStatus(verdict: AiCriterionVerdictStatus): ConformanceStatus | null {
  if (verdict === 'likely-supports') return 'supports';
  if (verdict === 'likely-issue') return 'partially-supports';
  if (verdict === 'likely-na') return 'not-applicable';
  return null;
}

const STATUS_TEXT_CLASS: Record<ConformanceStatus, string> = {
  supports: 'text-emerald-700 dark:text-emerald-400',
  'partially-supports': 'text-amber-700 dark:text-amber-400',
  'does-not-support': 'text-red-700 dark:text-red-400',
  'not-applicable': 'text-slate-500 dark:text-slate-400',
  'not-evaluated': 'text-slate-600 dark:text-slate-300'
};

export const ManualReviewStep: React.FC<ManualReviewStepProps> = ({
  audit,
  aiReviewAvailable,
  aiModel,
  onUpdateManualReview,
  onUpdateKeyboardCheck,
  onUpdateChecklistOutcome,
  onSaveAiReview,
  onAcceptHighConfidenceAi,
  onGoExport
}) => {
  const [tab, setTab] = useState<ReviewTab>('wcag');
  const [levelFilter, setLevelFilter] = useState<'all' | 'A' | 'AA'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ConformanceStatus>('all');
  const [themeFilter, setThemeFilter] = useState<string>('all');
  const [automationFilter, setAutomationFilter] = useState<'all' | ChecklistAutomationTier | 'pending'>('all');
  const [expandedItem, setExpandedItem] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const evaluations = useMemo(() => evaluateAllCriteria(audit), [audit]);

  const counts = useMemo(() => {
    const manualDone = evaluations.filter((e) => e.status !== 'not-evaluated').length;
    return {
      total: evaluations.length,
      evaluated: manualDone,
      notEvaluated: evaluations.length - manualDone,
      failed: evaluations.filter(
        (e) => e.status === 'partially-supports' || e.status === 'does-not-support'
      ).length,
      kbDone: DEFAULT_KEYBOARD_CHECKS.filter(
        (k) => (audit.keyboardChecks[k.id]?.status || 'pending') !== 'pending'
      ).length,
      clDone: CHECKLIST_ITEMS.filter(
        (item) => (audit.checklistOutcomes[item.id] || 'pending') !== 'pending'
      ).length
    };
  }, [evaluations, audit.keyboardChecks, audit.checklistOutcomes]);

  const filteredEvals = useMemo(() => {
    return evaluations.filter((ev) => {
      if (levelFilter !== 'all' && ev.spec.level !== levelFilter) return false;
      if (statusFilter !== 'all' && ev.status !== statusFilter) return false;
      return true;
    });
  }, [evaluations, levelFilter, statusFilter]);

  const checklistThemes = useMemo(() => {
    const set = new Set(CHECKLIST_ITEMS.map((i) => i.theme));
    return Array.from(set).sort();
  }, []);

  const tierCounts = useMemo(() => {
    let pw = 0;
    let hybrid = 0;
    let human = 0;
    for (const item of CHECKLIST_ITEMS) {
      const t = getChecklistAutomationMeta(item.id).tier;
      if (t === 'playwright') pw++;
      else if (t === 'hybrid') hybrid++;
      else human++;
    }
    return { pw, hybrid, human };
  }, []);

  const filteredChecklist = useMemo(() => {
    return CHECKLIST_ITEMS.filter((i) => {
      if (themeFilter !== 'all' && i.theme !== themeFilter) return false;
      if (automationFilter === 'pending') {
        return (audit.checklistOutcomes[i.id] || 'pending') === 'pending';
      }
      if (automationFilter !== 'all') {
        return getChecklistAutomationMeta(i.id).tier === automationFilter;
      }
      return true;
    });
  }, [themeFilter, automationFilter, audit.checklistOutcomes]);

  const pendingCriteriaForAi = useMemo(
    () => evaluations.filter((e) => e.status === 'not-evaluated'),
    [evaluations]
  );

  const pendingChecklistForAi = useMemo(
    () => CHECKLIST_ITEMS.filter((i) => (audit.checklistOutcomes[i.id] || 'pending') === 'pending'),
    [audit.checklistOutcomes]
  );

  const aiCounts = useMemo(() => {
    const critEntries = Object.values(audit.aiVerdicts || {});
    const clEntries = Object.values(audit.aiChecklistVerdicts || {});
    const highConfCrit = critEntries.filter(
      (v) =>
        v.confidence === 'high' &&
        (v.verdict === 'likely-supports' || v.verdict === 'likely-na') &&
        (audit.manualReviews[v.id]?.status || 'not-evaluated') === 'not-evaluated'
    ).length;
    const highConfCl = clEntries.filter(
      (v) =>
        v.confidence === 'high' &&
        (v.verdict === 'pass' || v.verdict === 'na') &&
        (audit.checklistOutcomes[v.id] || 'pending') === 'pending'
    ).length;
    return {
      totalCrit: critEntries.length,
      totalCl: clEntries.length,
      highConfReady: highConfCrit + highConfCl
    };
  }, [audit.aiVerdicts, audit.aiChecklistVerdicts, audit.manualReviews, audit.checklistOutcomes]);

  const handleRunAiPreReview = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const payload = {
        targetLabel: audit.meta.targetLabel,
        targetUrl: audit.meta.targetUrl,
        lang: audit.inventory.lang,
        title: audit.inventory.title,
        headings: audit.inventory.headings.slice(0, 40).map((h) => ({
          level: h.level,
          text: h.text,
          isEmpty: h.isEmpty,
          isSkippedLevel: h.isSkippedLevel
        })),
        landmarks: audit.inventory.landmarks.slice(0, 30).map((l) => ({
          role: l.role,
          tagName: l.tagName,
          label: l.label
        })),
        images: audit.inventory.images.slice(0, 40).map((i) => ({
          src: i.src,
          alt: i.alt,
          isDecorative: i.isDecorative,
          issue: i.issue
        })),
        formControls: audit.inventory.formControls.slice(0, 40).map((c) => ({
          tagName: c.tagName,
          type: c.type,
          label: c.label,
          required: c.required,
          autocomplete: c.autocomplete,
          issue: c.issue
        })),
        links: audit.inventory.links.slice(0, 50).map((l) => ({
          text: l.text,
          href: l.href,
          opensNewTab: l.opensNewTab,
          issue: l.issue
        })),
        ariaSnapshot: audit.inventory.ariaSnapshot,
        tabStopCount: audit.inventory.tabStops?.length || 0,
        findings: audit.findings
          .filter((f) => !f.resolved)
          .slice(0, 40)
          .map((f) => ({
            wcagCriterion: f.wcagCriterion,
            severity: f.severity,
            title: f.title,
            selector: f.selector
          })),
        pendingCriteria: pendingCriteriaForAi.map((e) => ({
          id: e.spec.id,
          level: e.spec.level,
          title: e.spec.title,
          description: e.spec.description.slice(0, 320)
        })),
        pendingChecklist: pendingChecklistForAi.slice(0, 45).map((i) => ({
          id: i.id,
          theme: i.theme,
          title: i.title.slice(0, 220),
          wcag: i.wcagRaw
        }))
      };

      const res = await fetch('/api/ai-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gemini semantic pre-evaluation failed.');
      }

      const critMap: Record<string, AiCriterionVerdict> = {};
      for (const v of data.criteriaVerdicts || []) {
        critMap[v.id] = v;
      }
      const clMap: Record<string, AiChecklistVerdict> = {};
      for (const v of data.checklistVerdicts || []) {
        clMap[v.id] = v;
      }
      onSaveAiReview(
        {
          model: String(data.model || aiModel),
          evaluatedAt: String(data.evaluatedAt || new Date().toISOString()),
          summary: String(data.summary || 'Gemini semantic pre-evaluation completed.')
        },
        critMap,
        clMap
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to complete AI pre-evaluation.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleBulkAcceptHighConfidence = () => {
    const now = new Date().toISOString();
    const nextManual = { ...audit.manualReviews };
    for (const v of Object.values(audit.aiVerdicts || {})) {
      const mapped = mapAiCriterionToStatus(v.verdict);
      if (
        v.confidence === 'high' &&
        (v.verdict === 'likely-supports' || v.verdict === 'likely-na') &&
        mapped &&
        (nextManual[v.id]?.status || 'not-evaluated') === 'not-evaluated'
      ) {
        nextManual[v.id] = {
          status: mapped,
          notes: `[AI-assisted · ${audit.aiReviewMeta?.model || aiModel}, accepted] ${v.rationale}`,
          updatedAt: now
        };
      }
    }

    const nextClOutcomes = { ...audit.checklistOutcomes };
    const nextClSources = { ...(audit.checklistSources || {}) };
    const nextClNotes = { ...(audit.checklistNotes || {}) };
    for (const v of Object.values(audit.aiChecklistVerdicts || {})) {
      if (
        v.confidence === 'high' &&
        (v.verdict === 'pass' || v.verdict === 'na') &&
        (nextClOutcomes[v.id] || 'pending') === 'pending'
      ) {
        nextClOutcomes[v.id] = v.verdict;
        nextClSources[v.id] = 'manual';
        nextClNotes[v.id] = `[AI-assisted, accepted] ${v.rationale}`;
      }
    }
    onAcceptHighConfidenceAi(nextManual, nextClOutcomes, nextClSources, nextClNotes);
  };

  const safeExternalUrl = (url: string) => (/^https?:\/\//i.test(url) ? url : null);

  return (
    <div className="mx-auto max-w-6xl space-y-8 py-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800 md:flex-row md:items-end">
        <div className="space-y-1.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">{counts.evaluated} / {counts.total} criteria evaluated</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{counts.notEvaluated} pending manual sign-off</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{counts.failed} failing</span>
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 md:text-3xl">
            Manual verification &amp; keyboard review
          </h1>
          <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-300">
            Record real keyboard, screen-reader, and visual judgments here. Unreviewed criteria
            remain Not Evaluated in your exported VPAT and EU Accessibility Statement.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoExport}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#0f5f6e] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0b4a56] dark:bg-[#38bdf8] dark:text-slate-950 dark:hover:bg-[#7dd3fc]"
        >
          Proceed to export
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Optional Gemini Flash Lite semantic pre-evaluation bar */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900 md:flex-row md:items-center">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <Sparkles className="h-3.5 w-3.5 text-[#0f5f6e] dark:text-[#38bdf8]" aria-hidden="true" />
              AI semantic pre-evaluation
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{aiModel}</span>
            <span aria-hidden="true">·</span>
            <span>Advisory only (never auto-certifies exports)</span>
          </div>
          {audit.aiReviewMeta ? (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {audit.aiReviewMeta.summary} ({aiCounts.totalCrit} WCAG criteria · {aiCounts.totalCl} checklist suggestions)
            </p>
          ) : aiReviewAvailable ? (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Pre-evaluate {pendingCriteriaForAi.length} pending WCAG criteria and {Math.min(pendingChecklistForAi.length, 45)} pending checklist items using the lowest-cost Gemini model.
            </p>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              AI pre-evaluation is optional. Click to run against {pendingCriteriaForAi.length} pending WCAG criteria and {Math.min(pendingChecklistForAi.length, 45)} checklist items when connected.
            </p>
          )}
          {aiError && (
            <p role="alert" className="text-xs text-red-700 dark:text-red-400">
              {aiError}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {aiCounts.highConfReady > 0 && (
            <button
              type="button"
              onClick={handleBulkAcceptHighConfidence}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Accept high-confidence ({aiCounts.highConfReady})
            </button>
          )}
          <button
            type="button"
            disabled={aiLoading || (pendingCriteriaForAi.length === 0 && pendingChecklistForAi.length === 0)}
            onClick={handleRunAiPreReview}
            className="inline-flex min-h-[38px] items-center gap-2 whitespace-nowrap rounded-lg border border-[#0f5f6e] bg-[#0f5f6e]/5 px-4 text-xs font-semibold text-[#0f5f6e] transition-colors hover:bg-[#0f5f6e]/10 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#38bdf8] dark:bg-[#38bdf8]/10 dark:text-[#38bdf8] dark:hover:bg-[#38bdf8]/20"
          >
            {aiLoading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Evaluating...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {audit.aiReviewMeta ? 'Re-run AI review' : 'Pre-evaluate with AI'}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Section tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Manual review sections"
          className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'wcag'}
            onClick={() => setTab('wcag')}
            className={`whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
              tab === 'wcag'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50'
            }`}
          >
            WCAG 2.2 AA matrix ({counts.evaluated}/{counts.total})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'keyboard'}
            onClick={() => setTab('keyboard')}
            className={`whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
              tab === 'keyboard'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50'
            }`}
          >
            Keyboard recording ({counts.kbDone}/{DEFAULT_KEYBOARD_CHECKS.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'checklist'}
            onClick={() => setTab('checklist')}
            className={`whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
              tab === 'checklist'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50'
            }`}
          >
            Conformity checklist ({counts.clDone}/{CHECKLIST_ITEMS.length})
          </button>
        </div>

        {tab === 'wcag' && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="wcag-level" className="sr-only">
              Filter by WCAG level
            </label>
            <select
              id="wcag-level"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as 'all' | 'A' | 'AA')}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="all">Levels A &amp; AA</option>
              <option value="A">Level A only</option>
              <option value="AA">Level AA only</option>
            </select>

            <label htmlFor="wcag-status" className="sr-only">
              Filter by conformance status
            </label>
            <select
              id="wcag-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ConformanceStatus)}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="all">All statuses</option>
              <option value="not-evaluated">Not Evaluated</option>
              <option value="does-not-support">Does Not Support</option>
              <option value="partially-supports">Partially Supports</option>
              <option value="supports">Supports</option>
              <option value="not-applicable">Not Applicable</option>
            </select>
          </div>
        )}

        {tab === 'checklist' && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="checklist-automation" className="sr-only">
              Filter checklist by automation coverage
            </label>
            <select
              id="checklist-automation"
              value={automationFilter}
              onChange={(e) =>
                setAutomationFilter(
                  e.target.value as 'all' | ChecklistAutomationTier | 'pending'
                )
              }
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="all">All checks ({CHECKLIST_ITEMS.length})</option>
              <option value="playwright">Playwright automated ({tierCounts.pw})</option>
              <option value="hybrid">Hybrid · PW hint + review ({tierCounts.hybrid})</option>
              <option value="human-or-ai">Human / AI judgment ({tierCounts.human})</option>
              <option value="pending">Still pending ({CHECKLIST_ITEMS.length - counts.clDone})</option>
            </select>

            <label htmlFor="checklist-theme" className="sr-only">
              Filter checklist by theme
            </label>
            <select
              id="checklist-theme"
              value={themeFilter}
              onChange={(e) => setThemeFilter(e.target.value)}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="all">All themes</option>
              {checklistThemes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* TAB 1: WCAG 2.2 AA 55-CRITERIA MATRIX */}
      {tab === 'wcag' && (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {filteredEvals.map((ev) => {
            const manual = audit.manualReviews[ev.spec.id];
            const currentValue: ConformanceStatus = manual?.status ?? 'not-evaluated';
            const currentNote = manual?.notes ?? '';
            return (
              <div key={ev.spec.id} className="grid gap-4 p-4 md:grid-cols-[1fr_200px] md:items-start">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {ev.spec.id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Level {ev.spec.level}</span>
                    <span aria-hidden="true">·</span>
                    <span>{ev.spec.principle}</span>
                    {ev.spec.wcag22New && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#0f5f6e] dark:text-[#38bdf8]">New in 2.2</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className={`font-medium ${STATUS_TEXT_CLASS[ev.status]}`}>
                      {formatConformanceLabel(ev.status)}
                    </span>
                    {ev.source === 'automated-pass' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#0f5f6e] dark:text-[#38bdf8]">
                          Verified by Playwright / automation
                        </span>
                      </>
                    )}
                    {ev.source === 'imported-na' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          Auto N/A (Playwright)
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    {ev.spec.title}
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {ev.spec.description}
                  </p>
                  {ev.findings.length > 0 && (
                    <p className="text-xs text-red-700 dark:text-red-400">
                      {ev.findings.length} open automated finding(s) linked —{' '}
                      {ev.findings[0].title}
                    </p>
                  )}
                  {(ev.source === 'automated-pass' || ev.source === 'imported-na') &&
                    ev.note && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {ev.note}
                      </p>
                    )}
                  {(() => {
                    const ai = audit.aiVerdicts?.[ev.spec.id];
                    if (!ai) return null;
                    const mappedStatus = mapAiCriterionToStatus(ai.verdict);
                    const canApply = mappedStatus !== null && currentValue === 'not-evaluated';
                    return (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                        <div className="space-y-0.5">
                          <span className={`font-semibold ${AI_CRITERION_CLASS[ai.verdict]}`}>
                            AI verdict: {AI_CRITERION_LABEL[ai.verdict]}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {' '}· {ai.confidence} confidence — {ai.rationale}
                          </span>
                        </div>
                        {canApply && mappedStatus && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateManualReview(
                                ev.spec.id,
                                mappedStatus,
                                `[AI-assisted · ${audit.aiReviewMeta?.model || aiModel}, accepted] ${ai.rationale}`
                              )
                            }
                            className="inline-flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                          >
                            <Check className="h-3 w-3" aria-hidden="true" />
                            Apply
                          </button>
                        )}
                      </div>
                    );
                  })()}
                  <input
                    type="text"
                    aria-label={`Reviewer notes for ${ev.spec.id} ${ev.spec.title}`}
                    value={currentNote}
                    onChange={(e) =>
                      onUpdateManualReview(ev.spec.id, currentValue, e.target.value)
                    }
                    placeholder="Add tester evidence or screen-reader note..."
                    className="mt-2 min-h-[34px] w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor={`status-${ev.spec.id}`}
                    className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                  >
                    Manual sign-off
                  </label>
                  <select
                    id={`status-${ev.spec.id}`}
                    value={currentValue}
                    onChange={(e) =>
                      onUpdateManualReview(
                        ev.spec.id,
                        e.target.value as ConformanceStatus,
                        currentNote
                      )
                    }
                    className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="not-evaluated">Not Evaluated (Auto)</option>
                    <option value="supports">Supports</option>
                    <option value="partially-supports">Partially Supports</option>
                    <option value="does-not-support">Does Not Support</option>
                    <option value="not-applicable">Not Applicable</option>
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: INTERACTIVE KEYBOARD RECORDING LOG */}
      {tab === 'keyboard' && (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {DEFAULT_KEYBOARD_CHECKS.map((item) => {
            const state = audit.keyboardChecks[item.id] || { status: 'pending', note: '' };
            return (
              <div key={item.id} className="grid gap-4 p-5 md:grid-cols-[1fr_240px]">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      WCAG {item.wcag}
                    </span>
                    <span aria-hidden="true">·</span>
                    {state.source === 'playwright' ? (
                      <span className="font-medium text-[#0f5f6e] dark:text-[#38bdf8]">
                        Verified by Playwright
                      </span>
                    ) : state.status !== 'pending' ? (
                      <span className="text-slate-600 dark:text-slate-300">
                        Verified by human
                      </span>
                    ) : item.id === 'kb-sr-announce' ? (
                      <span className="font-medium text-amber-700 dark:text-amber-400">
                        Requires screen reader check
                      </span>
                    ) : (
                      <span>Pending human check</span>
                    )}
                  </div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    {item.label}
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.description}
                  </p>
                  <input
                    type="text"
                    aria-label={`Observation for ${item.label}`}
                    value={state.note}
                    onChange={(e) => onUpdateKeyboardCheck(item.id, state.status, e.target.value)}
                    placeholder="Record observed focus behavior, browser, or assistive tool..."
                    className="mt-2 min-h-[34px] w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div className="flex flex-wrap items-start gap-1.5 md:justify-end">
                  {(
                    [
                      ['pass', 'Pass'],
                      ['fail', 'Fail'],
                      ['na', 'N/A'],
                      ['pending', 'Pending']
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdateKeyboardCheck(item.id, val, state.note)}
                      className={`min-h-[36px] whitespace-nowrap rounded-md px-3 text-xs font-medium transition-colors ${
                        state.status === val
                          ? val === 'pass'
                            ? 'bg-emerald-700 text-white'
                            : val === 'fail'
                              ? 'bg-red-700 text-white'
                              : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: REPO CONFORMITY CHECKLIST (75 REAL ITEMS) */}
      {tab === 'checklist' && (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {filteredChecklist.map((item) => {
            const outcome: ChecklistOutcome = audit.checklistOutcomes[item.id] || 'pending';
            const source = audit.checklistSources?.[item.id];
            const evidenceNote = audit.checklistNotes?.[item.id];
            const autoMeta = getChecklistAutomationMeta(item.id);
            const isExpanded = expandedItem === item.id;
            const infoUrl = safeExternalUrl(item.moreInfo);
            return (
              <div key={item.id} className="p-4">
                <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{item.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.theme}</span>
                      {item.wcagRaw.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{item.wcagRaw.join(', ')}</span>
                        </>
                      )}
                      {item.priority && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.priority}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      {source === 'playwright' ? (
                        <span className="font-medium text-[#0f5f6e] dark:text-[#38bdf8]">
                          Verified by Playwright
                        </span>
                      ) : autoMeta.tier === 'playwright' ? (
                        <span className="text-[#0f5f6e] dark:text-[#38bdf8]">
                          Playwright-automatable
                        </span>
                      ) : autoMeta.tier === 'hybrid' ? (
                        <span className="text-slate-600 dark:text-slate-300">
                          Hybrid (PW hint + judgment)
                        </span>
                      ) : (
                        <span className="text-amber-700 dark:text-amber-400">
                          Human / AI judgment
                        </span>
                      )}
                    </div>
                    <h2 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.title}
                    </h2>
                    {evidenceNote && (
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {evidenceNote}
                      </p>
                    )}
                    {(() => {
                      const ai = audit.aiChecklistVerdicts?.[item.id];
                      if (!ai) return null;
                      const canApply = ai.verdict !== 'needs-human' && outcome === 'pending';
                      return (
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                          <div>
                            <span className={`font-semibold ${AI_CHECKLIST_CLASS[ai.verdict]}`}>
                              AI verdict: {AI_CHECKLIST_LABEL[ai.verdict]}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {' '}· {ai.confidence} confidence — {ai.rationale}
                            </span>
                          </div>
                          {canApply && (
                            <button
                              type="button"
                              onClick={() => onUpdateChecklistOutcome(item.id, ai.verdict as ChecklistOutcome)}
                              className="inline-flex min-h-[26px] shrink-0 items-center gap-1 whitespace-nowrap rounded border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                              Apply
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <label htmlFor={`cl-${item.id}`} className="sr-only">
                      Outcome for {item.title}
                    </label>
                    <select
                      id={`cl-${item.id}`}
                      value={outcome}
                      onChange={(e) =>
                        onUpdateChecklistOutcome(item.id, e.target.value as ChecklistOutcome)
                      }
                      className="min-h-[36px] rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="pending">Pending</option>
                      <option value="pass">Pass</option>
                      <option value="fail">Fail</option>
                      <option value="na">Not Applicable</option>
                    </select>
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-label={isExpanded ? 'Hide verification steps' : 'Show verification steps'}
                      onClick={() => setExpandedItem(isExpanded ? null : item.id)}
                      className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-4 text-xs text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    {item.verifierSteps.length > 0 && (
                      <div>
                        <p className="mb-1 font-semibold text-slate-900 dark:text-slate-100">
                          How to verify
                        </p>
                        <ul className="list-disc space-y-1 pl-4">
                          {item.verifierSteps.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {item.exceptions.length > 0 && (
                      <div>
                        <p className="mb-1 font-semibold text-slate-900 dark:text-slate-100">
                          Exceptions
                        </p>
                        <p>{item.exceptions.join(' ')}</p>
                      </div>
                    )}
                    {infoUrl && (
                      <a
                        href={infoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 pt-1 font-medium text-[#0f5f6e] hover:underline dark:text-[#38bdf8]"
                      >
                        Read guideline reference
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import conformityData from '../data/conformityChecklist.json';
import {
  getChecklistAutomationMeta,
  type ChecklistAutomationTier
} from '../data/checklistAutomation';
import { DEFAULT_KEYBOARD_CHECKS } from '../data/wcag22';
import type {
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
  onUpdateManualReview: (criterionId: string, status: ConformanceStatus, notes: string) => void;
  onUpdateKeyboardCheck: (checkId: string, status: ChecklistOutcome, note: string) => void;
  onUpdateChecklistOutcome: (itemId: string, outcome: ChecklistOutcome) => void;
  onGoExport: () => void;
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
  onUpdateManualReview,
  onUpdateKeyboardCheck,
  onUpdateChecklistOutcome,
  onGoExport
}) => {
  const [tab, setTab] = useState<ReviewTab>('wcag');
  const [levelFilter, setLevelFilter] = useState<'all' | 'A' | 'AA'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ConformanceStatus>('all');
  const [themeFilter, setThemeFilter] = useState<string>('all');
  const [automationFilter, setAutomationFilter] = useState<'all' | ChecklistAutomationTier | 'pending'>('all');
  const [expandedItem, setExpandedItem] = useState<string | null>(null);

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

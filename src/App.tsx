import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Moon, Sun } from 'lucide-react';
import { ExportStep } from './components/ExportStep';
import { FindingsStep } from './components/FindingsStep';
import { ManualReviewStep } from './components/ManualReviewStep';
import { ScanStep } from './components/ScanStep';
import { UserGuideModal } from './components/UserGuideModal';
import type {
  AiChecklistVerdict,
  AiCriterionVerdict,
  AiReviewMeta,
  AppStep,
  AuditRecord,
  ChecklistOutcome,
  ConformanceStatus,
  ReportProfile
} from './types/audit';
import { createAuditRecordFromScan, parseImportedReportJson } from './utils/importers';
import { loadSavedAudits, loadTheme, saveAudits, saveTheme } from './utils/storage';

const NAV_ITEMS: Array<{ key: AppStep; label: string }> = [
  { key: 'scan', label: 'Scan Target' },
  { key: 'findings', label: 'Findings' },
  { key: 'manual', label: 'Manual Review' },
  { key: 'export', label: 'Export Report' }
];

export function App() {
  const [step, setStep] = useState<AppStep>('scan');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [savedAudits, setSavedAudits] = useState<AuditRecord[]>(() => loadSavedAudits());
  const [currentAudit, setCurrentAudit] = useState<AuditRecord | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playwrightAvailable, setPlaywrightAvailable] = useState<boolean>(true);
  const [aiReviewAvailable, setAiReviewAvailable] = useState<boolean>(false);
  const [aiModel, setAiModel] = useState<string>('gemini-3.5-flash-lite');
  const [guideOpen, setGuideOpen] = useState(false);
  const guideBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (typeof data?.playwrightAvailable === 'boolean') {
          setPlaywrightAvailable(data.playwrightAvailable);
        }
        if (typeof data?.aiReviewAvailable === 'boolean') {
          setAiReviewAvailable(data.aiReviewAvailable);
        }
        if (typeof data?.aiModel === 'string' && data.aiModel) {
          setAiModel(data.aiModel);
        }
      })
      .catch(() => {
        // leave default
      });
    return () => {
      active = false;
    };
  }, [step]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveAudits(savedAudits);
  }, [savedAudits]);

  const commitAudit = (record: AuditRecord) => {
    setCurrentAudit(record);
    setSavedAudits((prev) => {
      const rest = prev.filter((a) => a.id !== record.id);
      return [record, ...rest].slice(0, 12);
    });
  };

  const handleScanUrl = async (url: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/scan-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to scan URL.');
      }
      commitAudit(createAuditRecordFromScan(data));
      setStep('findings');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan target URL.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleScanHtml = async (html: string, label: string, url?: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/scan-html', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ html, label, url })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to analyze HTML.');
      }
      commitAudit(createAuditRecordFromScan(data));
      setStep('findings');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze HTML markup.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleScanPlaywright = async (url: string, maxTabSteps: number) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/scan-playwright', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, maxTabSteps })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to run Playwright browser audit.');
      }
      commitAudit(createAuditRecordFromScan(data));
      setStep('findings');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run Playwright browser scan.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRunPlaywrightSample = async (maxTabSteps = 40) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/scan-playwright-sample', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maxTabSteps })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to run Playwright sample audit.');
      }
      commitAudit(createAuditRecordFromScan(data));
      setStep('findings');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run Playwright sample audit.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRunSample = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/scan-sample', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to run sample audit.');
      }
      commitAudit(createAuditRecordFromScan(data));
      setStep('findings');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run sample scan.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleImportReport = (rawJson: string) => {
    setError(null);
    try {
      const parsed = parseImportedReportJson(rawJson);
      const record = createAuditRecordFromScan(
        {
          meta: {
            targetLabel: parsed.targetLabel,
            targetUrl: parsed.targetUrl,
            sourceType: parsed.sourceType || 'report-import',
            scannedAt: new Date().toISOString(),
            automatedChecksRun: parsed.automatedChecksRun,
            browserEngine: parsed.browserEngine,
            note: parsed.note
          },
          findings: parsed.findings,
          inventory: parsed.inventory
        },
        {
          passedCriteria: parsed.passedCriteria,
          inapplicableCriteria: parsed.inapplicableCriteria,
          behavioralChecks: parsed.behavioralChecks,
          keyboardChecks: parsed.keyboardChecks
        }
      );
      commitAudit(record);
      setStep('findings');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse report JSON.');
    }
  };

  const handleToggleResolved = (findingIndex: number) => {
    if (!currentAudit) return;
    const nextFindings = currentAudit.findings.map((f, idx) =>
      idx === findingIndex ? { ...f, resolved: !f.resolved } : f
    );
    commitAudit({ ...currentAudit, findings: nextFindings });
  };

  const handleUpdateManualReview = (
    criterionId: string,
    status: ConformanceStatus,
    notes: string
  ) => {
    if (!currentAudit) return;
    commitAudit({
      ...currentAudit,
      manualReviews: {
        ...currentAudit.manualReviews,
        [criterionId]: { status, notes, updatedAt: new Date().toISOString() }
      }
    });
  };

  const handleUpdateKeyboardCheck = (
    checkId: string,
    status: ChecklistOutcome,
    note: string
  ) => {
    if (!currentAudit) return;
    commitAudit({
      ...currentAudit,
      keyboardChecks: {
        ...currentAudit.keyboardChecks,
        [checkId]: { status, note, source: 'manual' }
      }
    });
  };

  const handleUpdateChecklistOutcome = (itemId: string, outcome: ChecklistOutcome) => {
    if (!currentAudit) return;
    commitAudit({
      ...currentAudit,
      checklistOutcomes: {
        ...currentAudit.checklistOutcomes,
        [itemId]: outcome
      },
      checklistSources: {
        ...(currentAudit.checklistSources || {}),
        [itemId]: 'manual'
      }
    });
  };

  const handleSaveAiReview = (
    meta: AiReviewMeta,
    criteriaVerdicts: Record<string, AiCriterionVerdict>,
    checklistVerdicts: Record<string, AiChecklistVerdict>
  ) => {
    if (!currentAudit) return;
    commitAudit({
      ...currentAudit,
      aiReviewMeta: meta,
      aiVerdicts: {
        ...(currentAudit.aiVerdicts || {}),
        ...criteriaVerdicts
      },
      aiChecklistVerdicts: {
        ...(currentAudit.aiChecklistVerdicts || {}),
        ...checklistVerdicts
      }
    });
  };

  const handleAcceptHighConfidenceAi = (
    nextManualReviews: AuditRecord['manualReviews'],
    nextChecklistOutcomes: AuditRecord['checklistOutcomes'],
    nextChecklistSources: Record<string, 'playwright' | 'manual'>,
    nextChecklistNotes: Record<string, string>
  ) => {
    if (!currentAudit) return;
    commitAudit({
      ...currentAudit,
      manualReviews: nextManualReviews,
      checklistOutcomes: nextChecklistOutcomes,
      checklistSources: nextChecklistSources,
      checklistNotes: nextChecklistNotes
    });
  };

  const handleUpdateProfile = (nextProfile: ReportProfile) => {
    if (!currentAudit) return;
    commitAudit({ ...currentAudit, reportProfile: nextProfile });
  };

  const handleOpenSaved = (audit: AuditRecord) => {
    setCurrentAudit(audit);
    setStep('findings');
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteSaved = (id: string) => {
    setSavedAudits((prev) => prev.filter((a) => a.id !== id));
    if (currentAudit?.id === id) {
      setCurrentAudit(null);
      setStep('scan');
    }
  };

  const handleNewAudit = () => {
    setError(null);
    setStep('scan');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#0B1120]/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <button
            type="button"
            onClick={handleNewAudit}
            className="whitespace-nowrap shrink-0 font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50"
          >
            Clearcheck
          </button>

          <nav aria-label="Audit workflow" className="hidden items-center gap-6 md:flex">
            {NAV_ITEMS.map((item) => {
              const disabled = item.key !== 'scan' && !currentAudit;
              const active = step === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={disabled}
                  onClick={() => setStep(item.key)}
                  aria-current={active ? 'step' : undefined}
                  className={`whitespace-nowrap shrink-0 border-b-2 py-1 text-sm font-medium transition-colors ${
                    active
                      ? 'border-[#0f5f6e] text-slate-900 dark:border-[#38bdf8] dark:text-slate-50'
                      : disabled
                        ? 'cursor-not-allowed border-transparent text-slate-300 dark:text-slate-600'
                        : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              ref={guideBtnRef}
              type="button"
              onClick={() => setGuideOpen(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              User Guide
            </button>
            <button
              type="button"
              onClick={handleNewAudit}
              className="inline-flex min-h-[38px] whitespace-nowrap shrink-0 items-center rounded-lg bg-[#0f5f6e] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0b4a56] dark:bg-[#38bdf8] dark:text-slate-950 dark:hover:bg-[#7dd3fc]"
            >
              New Audit
            </button>
          </div>
        </div>
      </header>

      {/* Mobile step switcher */}
      {currentAudit && (
        <nav
          aria-label="Audit workflow steps"
          className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-900 md:hidden"
        >
          {NAV_ITEMS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setStep(item.key)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
                step === item.key
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      )}

      <main id="main-content" tabIndex={-1} className="flex-1 px-4 sm:px-6">
        {step === 'scan' && (
          <ScanStep
            onScanUrl={handleScanUrl}
            onScanPlaywright={handleScanPlaywright}
            onScanHtml={handleScanHtml}
            onImportReport={handleImportReport}
            onRunSample={handleRunSample}
            onRunPlaywrightSample={handleRunPlaywrightSample}
            playwrightAvailable={playwrightAvailable}
            savedAudits={savedAudits}
            onOpenSaved={handleOpenSaved}
            onDeleteSaved={handleDeleteSaved}
            isLoading={isLoading}
            error={error}
            onClearError={() => setError(null)}
          />
        )}

        {step === 'findings' && currentAudit && (
          <FindingsStep
            audit={currentAudit}
            onToggleResolved={handleToggleResolved}
            onGoManual={() => setStep('manual')}
            onGoExport={() => setStep('export')}
          />
        )}

        {step === 'manual' && currentAudit && (
          <ManualReviewStep
            audit={currentAudit}
            aiReviewAvailable={aiReviewAvailable}
            aiModel={aiModel}
            onUpdateManualReview={handleUpdateManualReview}
            onUpdateKeyboardCheck={handleUpdateKeyboardCheck}
            onUpdateChecklistOutcome={handleUpdateChecklistOutcome}
            onSaveAiReview={handleSaveAiReview}
            onAcceptHighConfidenceAi={handleAcceptHighConfidenceAi}
            onGoExport={() => setStep('export')}
          />
        )}

        {step === 'export' && currentAudit && (
          <ExportStep audit={currentAudit} onUpdateProfile={handleUpdateProfile} />
        )}
      </main>

      <footer className="mt-12 border-t border-slate-200 py-6 dark:border-slate-800">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-500 dark:text-slate-400 sm:px-6">
          <p>Clearcheck · Audits saved locally in your browser · Optional Gemini Flash Lite semantic pre-review</p>
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {theme === 'light' ? (
              <>
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                Dark mode
              </>
            ) : (
              <>
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                Light mode
              </>
            )}
          </button>
        </div>
      </footer>

      <UserGuideModal
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        returnFocusRef={guideBtnRef}
      />
    </div>
  );
}

export default App;

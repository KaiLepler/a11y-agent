import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Eye, Printer } from 'lucide-react';
import type { AuditRecord, ReportProfile } from '../types/audit';
import { OutputPreviewModal } from './OutputPreviewModal';
import {
  evaluateAllCriteria,
  generateAgenticTodoMarkdown,
  generateEarlJsonLd,
  generateEuStatementMarkdown,
  generateSarifJson,
  generateTodoMarkdown,
  generateVpat25IntMarkdown
} from '../utils/exporters';
import { downloadTextFile } from '../utils/storage';

type ExportFormat = 'vpat-int' | 'eu-statement' | 'earl' | 'sarif' | 'todo' | 'agentic-todo';

interface ExportStepProps {
  audit: AuditRecord;
  onUpdateProfile: (next: ReportProfile) => void;
}

const FORMAT_META: Record<
  ExportFormat,
  { label: string; ext: string; mime: string; desc: string }
> = {
  'vpat-int': {
    label: 'VPAT 2.5Rev INT',
    ext: 'vpat25-int.md',
    mime: 'text/markdown;charset=utf-8',
    desc: 'International Edition ACR table covering WCAG 2.2 A/AA with EN 301 549 & Revised Section 508 cross-reference.'
  },
  'eu-statement': {
    label: 'EU EAA Statement',
    ext: 'eu-accessibility-statement.md',
    mime: 'text/markdown;charset=utf-8',
    desc: 'EU Model Accessibility Statement aligned with Decision (EU) 2018/1523 and EN 301 549.'
  },
  earl: {
    label: 'W3C EARL JSON-LD',
    ext: 'a11y-earl-results.json',
    mime: 'application/ld+json;charset=utf-8',
    desc: 'Canonical machine-readable test result graph covering all 55 WCAG 2.2 Level A & AA criteria.'
  },
  sarif: {
    label: 'OASIS SARIF v2.1.0',
    ext: 'a11y-results.sarif',
    mime: 'application/sarif+json;charset=utf-8',
    desc: 'Code scanning report format compatible with GitHub Security tab and Azure DevOps.'
  },
  todo: {
    label: 'A11Y-TODO.md',
    ext: 'A11Y-TODO.md',
    mime: 'text/markdown;charset=utf-8',
    desc: 'Prioritized developer remediation checklist with canonical finding IDs.'
  },
  'agentic-todo': {
    label: 'a11y-agentic-todo.md',
    ext: 'a11y-agentic-todo.md',
    mime: 'text/markdown;charset=utf-8',
    desc: 'Remediation backlog reprioritized (P0–P3) for seamless navigation and action reliability by AI/browser agents.'
  }
};

export const ExportStep: React.FC<ExportStepProps> = ({ audit, onUpdateProfile }) => {
  const [format, setFormat] = useState<ExportFormat>('vpat-int');
  const [copied, setCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewBtnRef = useRef<HTMLButtonElement | null>(null);

  const evals = useMemo(() => evaluateAllCriteria(audit), [audit]);

  const summary = useMemo(
    () => ({
      supports: evals.filter((e) => e.status === 'supports').length,
      partial: evals.filter((e) => e.status === 'partially-supports').length,
      doesNot: evals.filter((e) => e.status === 'does-not-support').length,
      na: evals.filter((e) => e.status === 'not-applicable').length,
      notEval: evals.filter((e) => e.status === 'not-evaluated').length
    }),
    [evals]
  );

  const renderedOutput = useMemo(() => {
    switch (format) {
      case 'vpat-int':
        return generateVpat25IntMarkdown(audit);
      case 'eu-statement':
        return generateEuStatementMarkdown(audit);
      case 'earl':
        return generateEarlJsonLd(audit);
      case 'sarif':
        return generateSarifJson(audit);
      case 'todo':
        return generateTodoMarkdown(audit);
      case 'agentic-todo':
        return generateAgenticTodoMarkdown(audit);
    }
  }, [audit, format]);

  const slug = audit.meta.targetLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'audit';

  const filename =
    format === 'todo'
      ? 'A11Y-TODO.md'
      : format === 'agentic-todo'
        ? 'a11y-agentic-todo.md'
        : `${slug}-${FORMAT_META[format].ext}`;

  const handleCopy = () => {
    void navigator.clipboard?.writeText(renderedOutput);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleField = (key: keyof ReportProfile, value: string) => {
    onUpdateProfile({ ...audit.reportProfile, [key]: value });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 py-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800 md:flex-row md:items-end">
        <div className="space-y-1.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">{summary.supports} Supports</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{summary.partial} Partially Supports</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{summary.doesNot} Does Not Support</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{summary.na} N/A</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{summary.notEval} Not Evaluated</span>
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 md:text-3xl">
            Export compliance reports
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Every export is generated deterministically from your automated findings and manual
            sign-offs.
          </p>
        </div>

        <div className="no-print flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={() => downloadTextFile(filename, renderedOutput, FORMAT_META[format].mime)}
            className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#0f5f6e] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0b4a56] dark:bg-[#38bdf8] dark:text-slate-950 dark:hover:bg-[#7dd3fc]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download{' '}
            {format === 'todo'
              ? 'A11Y-TODO.md'
              : format === 'agentic-todo'
                ? 'a11y-agentic-todo.md'
                : FORMAT_META[format].label}
          </button>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[320px_1fr]">
        {/* Report Metadata Profile */}
        <section className="no-print space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Report details
          </h2>
          {(
            [
              ['productName', 'Product name', 'My Web App'],
              ['productVersion', 'Version / build', 'v1.0.0'],
              ['organization', 'Organization', 'Acme Corp'],
              ['reviewerName', 'Reviewer name', 'Accessibility Lead'],
              ['contactEmail', 'Contact email', 'accessibility@example.com'],
              ['feedbackUrl', 'Feedback URL', 'https://example.com/accessibility'],
              ['enforcementAuthority', 'Enforcement body', 'National supervisory authority']
            ] as const
          ).map(([key, label, placeholder]) => (
            <div key={key} className="space-y-1">
              <label
                htmlFor={`profile-${key}`}
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                {label}
              </label>
              <input
                id={`profile-${key}`}
                type="text"
                value={audit.reportProfile[key]}
                onChange={(e) => handleField(key, e.target.value)}
                placeholder={placeholder}
                className="min-h-[36px] w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          ))}
        </section>

        {/* Format Switcher & Live Preview */}
        <section className="print-only-full min-w-0 space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Export formats"
              className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
            >
              {(Object.keys(FORMAT_META) as ExportFormat[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={format === key}
                  onClick={() => setFormat(key)}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    format === key
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50'
                  }`}
                >
                  {FORMAT_META[key].label}
                </button>
              ))}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                ref={previewBtnRef}
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-md border border-[#0f5f6e] bg-[#0f5f6e]/5 px-3 text-xs font-medium text-[#0f5f6e] hover:bg-[#0f5f6e]/10 dark:border-[#38bdf8] dark:bg-[#38bdf8]/10 dark:text-[#38bdf8] dark:hover:bg-[#38bdf8]/20"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Preview output
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy output
                  </>
                )}
              </button>
            </div>
          </div>

          <p className="no-print text-xs text-slate-500 dark:text-slate-400">
            {FORMAT_META[format].desc}
          </p>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              <span className="font-mono">{filename}</span>
              <span className="tabular-nums">{renderedOutput.length.toLocaleString()} chars</span>
            </div>
            <pre className="max-h-[620px] overflow-auto p-5 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
              {renderedOutput}
            </pre>
          </div>
        </section>
      </div>

      <OutputPreviewModal
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={FORMAT_META[format].label}
        filename={filename}
        content={renderedOutput}
        isMarkdown={FORMAT_META[format].mime.startsWith('text/markdown')}
        mimeType={FORMAT_META[format].mime}
        onDownload={() => downloadTextFile(filename, renderedOutput, FORMAT_META[format].mime)}
        returnFocusRef={previewBtnRef}
      />
    </div>
  );
};

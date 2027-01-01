import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Copy, Search } from 'lucide-react';
import type { AuditPillar, AuditRecord, Severity } from '../types/audit';
import { evaluateAllCriteria } from '../utils/exporters';

type FindingsTab = 'issues' | 'inventory' | 'headers';
type InventorySection =
  | 'tabstops'
  | 'aria'
  | 'headings'
  | 'landmarks'
  | 'images'
  | 'forms'
  | 'links';

interface FindingsStepProps {
  audit: AuditRecord;
  onToggleResolved: (findingIndex: number) => void;
  onGoManual: () => void;
  onGoExport: () => void;
}

const SEVERITY_STYLES: Record<Severity, string> = {
  critical: 'text-red-700 dark:text-red-400 font-semibold',
  serious: 'text-amber-700 dark:text-amber-400 font-semibold',
  moderate: 'text-slate-700 dark:text-slate-300 font-medium',
  minor: 'text-slate-500 dark:text-slate-400'
};

export const FindingsStep: React.FC<FindingsStepProps> = ({
  audit,
  onToggleResolved,
  onGoManual,
  onGoExport
}) => {
  const tabStops = audit.inventory.tabStops || [];
  const ariaSnapshot = audit.inventory.ariaSnapshot || '';
  const hasTabStops = tabStops.length > 0;
  const hasAriaSnapshot = ariaSnapshot.trim().length > 0;

  const [activeTab, setActiveTab] = useState<FindingsTab>('issues');
  const [inventorySection, setInventorySection] = useState<InventorySection>(
    hasTabStops ? 'tabstops' : 'headings'
  );
  const [severityFilter, setSeverityFilter] = useState<'all' | Severity>('all');
  const [pillarFilter, setPillarFilter] = useState<'all' | AuditPillar>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const evals = useMemo(() => evaluateAllCriteria(audit), [audit]);

  const counts = useMemo(() => {
    const open = audit.findings.filter((f) => !f.resolved);
    return {
      totalOpen: open.length,
      resolved: audit.findings.length - open.length,
      critical: open.filter((f) => f.severity === 'critical').length,
      serious: open.filter((f) => f.severity === 'serious').length,
      moderate: open.filter((f) => f.severity === 'moderate').length,
      minor: open.filter((f) => f.severity === 'minor').length,
      notEvaluated: evals.filter((e) => e.status === 'not-evaluated').length
    };
  }, [audit.findings, evals]);

  const filteredFindings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return audit.findings
      .map((finding, index) => ({ finding, index }))
      .filter(({ finding }) => {
        if (severityFilter !== 'all' && finding.severity !== severityFilter) return false;
        if (pillarFilter !== 'all' && finding.pillar !== pillarFilter) return false;
        if (!q) return true;
        return (
          finding.id.toLowerCase().includes(q) ||
          finding.title.toLowerCase().includes(q) ||
          finding.selector.toLowerCase().includes(q) ||
          finding.remediation.toLowerCase().includes(q)
        );
      });
  }, [audit.findings, severityFilter, pillarFilter, searchQuery]);

  const copyFix = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId((curr) => (curr === key ? null : curr)), 1500);
  };

  const formatBytes = (bytes?: number) => {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(1)} KB`;
  };

  const hasInventory =
    hasTabStops ||
    hasAriaSnapshot ||
    audit.inventory.headings.length > 0 ||
    audit.inventory.landmarks.length > 0 ||
    audit.inventory.images.length > 0 ||
    audit.inventory.formControls.length > 0 ||
    audit.inventory.links.length > 0;

  const behavioralList = audit.behavioralChecks
    ? Object.values(audit.behavioralChecks)
    : [];
  const behavioralPassed = behavioralList.filter((b) => b.status === 'pass').length;
  const behavioralFailed = behavioralList.filter((b) => b.status === 'fail').length;

  return (
    <div className="mx-auto max-w-6xl space-y-8 py-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800 md:flex-row md:items-end">
        <div className="space-y-1.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span>{audit.meta.browserEngine || audit.meta.sourceType.replace('-', ' ')}</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{audit.meta.scannedAt.slice(0, 10)}</span>
            {audit.meta.httpStatus ? (
              <>
                <span aria-hidden="true"> · </span>
                <span className="tabular-nums">HTTP {audit.meta.httpStatus}</span>
              </>
            ) : null}
            {audit.meta.responseTimeMs ? (
              <>
                <span aria-hidden="true"> · </span>
                <span className="tabular-nums">{audit.meta.responseTimeMs} ms</span>
              </>
            ) : null}
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{formatBytes(audit.meta.htmlSizeBytes)}</span>
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 md:text-3xl">
            {audit.meta.targetLabel}
          </h1>
          <p className="break-all font-mono text-xs text-slate-500 dark:text-slate-400">
            {audit.meta.targetUrl}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onGoExport}
            className="inline-flex min-h-[40px] items-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Preview exports
          </button>
          <button
            type="button"
            onClick={onGoManual}
            className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#0f5f6e] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0b4a56] dark:bg-[#38bdf8] dark:text-slate-950 dark:hover:bg-[#7dd3fc]"
          >
            Continue to manual review
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Honest Metrics Strip (no fake score gauges) */}
      <dl className="grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900 md:grid-cols-5 md:divide-x md:divide-y-0">
        <div className="p-4">
          <dt className="text-xs text-slate-500 dark:text-slate-400">Open findings</dt>
          <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
            {counts.totalOpen}
          </dd>
          <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {counts.resolved} marked resolved
          </dd>
        </div>
        <div className="p-4">
          <dt className="text-xs text-slate-500 dark:text-slate-400">Critical</dt>
          <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-red-700 dark:text-red-400">
            {counts.critical}
          </dd>
          <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Blocks access</dd>
        </div>
        <div className="p-4">
          <dt className="text-xs text-slate-500 dark:text-slate-400">Serious</dt>
          <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
            {counts.serious}
          </dd>
          <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Major barriers</dd>
        </div>
        <div className="p-4">
          <dt className="text-xs text-slate-500 dark:text-slate-400">Moderate &amp; Minor</dt>
          <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
            {counts.moderate + counts.minor}
          </dd>
          <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {counts.moderate} mod · {counts.minor} minor
          </dd>
        </div>
        <div className="col-span-2 p-4 md:col-span-1">
          <dt className="text-xs text-slate-500 dark:text-slate-400">Pending manual review</dt>
          <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0f5f6e] dark:text-[#38bdf8]">
            {counts.notEvaluated}
          </dd>
          <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">of 55 WCAG 2.2 AA</dd>
        </div>
      </dl>

      {behavioralList.length > 0 && (
        <section
          aria-label="Playwright behavioral verification summary"
          className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Real-browser Playwright verification
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                {behavioralPassed} passed
              </span>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums text-red-700 dark:text-red-400">
                {behavioralFailed} failed
              </span>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">{tabStops.length} tab stops walked</span>
            </p>
          </div>
          <div className="grid gap-x-6 gap-y-2.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
            {behavioralList.map((check) => (
              <div key={check.id} className="space-y-0.5">
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  <span className="font-mono">{check.wcag}</span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    {' '}
                    ·{' '}
                  </span>
                  <span
                    className={
                      check.status === 'pass'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : check.status === 'fail'
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }
                  >
                    {check.status === 'pass'
                      ? 'Pass'
                      : check.status === 'fail'
                        ? 'Fail'
                        : 'N/A'}
                  </span>
                </p>
                <p className="text-slate-600 dark:text-slate-400">{check.label}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {audit.meta.note && (
        <p className="text-sm text-slate-600 dark:text-slate-400">{audit.meta.note}</p>
      )}

      {/* Primary View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Findings sections"
          className="inline-flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'issues'}
            onClick={() => setActiveTab('issues')}
            className={`whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
              activeTab === 'issues'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50'
            }`}
          >
            Issues and fixes ({audit.findings.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'inventory'}
            onClick={() => setActiveTab('inventory')}
            className={`whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
              activeTab === 'inventory'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50'
            }`}
          >
            Element inventory
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'headers'}
            onClick={() => setActiveTab('headers')}
            className={`whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
              activeTab === 'headers'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50'
            }`}
          >
            Headers &amp; metadata
          </button>
        </div>

        {activeTab === 'issues' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <label htmlFor="finding-search" className="sr-only">
                Search findings
              </label>
              <input
                id="finding-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, rule, selector..."
                className="min-h-[38px] w-56 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <label htmlFor="severity-filter" className="sr-only">
              Filter by severity
            </label>
            <select
              id="severity-filter"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as 'all' | Severity)}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="all">All severities</option>
              <option value="critical">Critical</option>
              <option value="serious">Serious</option>
              <option value="moderate">Moderate</option>
              <option value="minor">Minor</option>
            </select>

            <label htmlFor="pillar-filter" className="sr-only">
              Filter by category
            </label>
            <select
              id="pillar-filter"
              value={pillarFilter}
              onChange={(e) => setPillarFilter(e.target.value as 'all' | AuditPillar)}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="all">All categories</option>
              <option value="accessibility">Accessibility</option>
              <option value="performance">Performance</option>
              <option value="seo">SEO</option>
              <option value="best-practices">Best practices</option>
              <option value="security">Security headers</option>
            </select>
          </div>
        )}
      </div>

      {/* TAB 1: ISSUES & FIXES */}
      {activeTab === 'issues' && (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {filteredFindings.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              No findings match the current filters.
            </div>
          ) : (
            filteredFindings.map(({ finding, index }) => (
              <article
                key={`${finding.id}-${index}`}
                className={`space-y-3 p-5 ${finding.resolved ? 'opacity-60' : ''}`}
              >
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className={SEVERITY_STYLES[finding.severity]}>
                        {finding.severity.charAt(0).toUpperCase() + finding.severity.slice(1)}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="capitalize text-slate-500 dark:text-slate-400">
                        {finding.pillar.replace('-', ' ')}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        {finding.id}
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                      {finding.title}
                    </h2>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        copyFix(
                          `${finding.id}-${index}`,
                          `${finding.id} (${finding.selector}) — ${finding.title}\nFix: ${finding.remediation}`
                        )
                      }
                      className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {copiedId === `${finding.id}-${index}` ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          Copy note
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleResolved(index)}
                      className={`inline-flex min-h-[34px] items-center whitespace-nowrap rounded-md px-3 text-xs font-medium transition-colors ${
                        finding.resolved
                          ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {finding.resolved ? 'Resolved' : 'Mark resolved'}
                    </button>
                  </div>
                </div>

                <p className="text-sm text-slate-600 dark:text-slate-300">{finding.description}</p>

                <div className="grid gap-3 pt-1 text-xs md:grid-cols-2">
                  <div className="overflow-x-auto rounded-lg bg-slate-50 px-3.5 py-2.5 font-mono text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    <div className="mb-1 font-sans text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Selector: {finding.selector}
                    </div>
                    <div className="break-all">{finding.snippet}</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-3.5 py-2.5 text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    <div className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Recommended fix
                    </div>
                    <p className="text-xs leading-relaxed">{finding.remediation}</p>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* TAB 2: ELEMENT INVENTORY */}
      {activeTab === 'inventory' && (
        <div className="space-y-4">
          {!hasInventory ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              Element inventory tables are extracted during live URL or HTML scans.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ...(hasTabStops ? ([['tabstops', `Tab stops (${tabStops.length})`]] as const) : []),
                    ...(hasAriaSnapshot ? ([['aria', 'ARIA tree snapshot']] as const) : []),
                    ['headings', `Headings (${audit.inventory.headings.length})`],
                    ['landmarks', `Landmarks (${audit.inventory.landmarks.length})`],
                    ['images', `Images (${audit.inventory.images.length})`],
                    ['forms', `Form controls (${audit.inventory.formControls.length})`],
                    ['links', `Links (${audit.inventory.links.length})`]
                  ] as ReadonlyArray<readonly [InventorySection, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setInventorySection(key)}
                    className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      inventorySection === key
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                {inventorySection === 'tabstops' && (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Step</th>
                        <th className="px-4 py-3">Role</th>
                        <th className="px-4 py-3">Accessible name</th>
                        <th className="px-4 py-3">Focus ring</th>
                        <th className="px-4 py-3">Obscured</th>
                        <th className="px-4 py-3">Size</th>
                        <th className="px-4 py-3">Selector</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {tabStops.map((stop) => (
                        <tr key={stop.step} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-500">
                            {stop.step}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-800 dark:text-slate-200">
                            {stop.role}
                          </td>
                          <td className="max-w-[220px] truncate px-4 py-2.5 text-xs text-slate-800 dark:text-slate-200">
                            {stop.accessibleName || '(no label)'}
                          </td>
                          <td className="px-4 py-2.5 text-xs">
                            {stop.hasVisibleFocusIndicator ? (
                              <span className="text-emerald-700 dark:text-emerald-400">Visible</span>
                            ) : (
                              <span className="font-medium text-red-700 dark:text-red-400">Missing</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs tabular-nums">
                            {stop.obscuredPercentage === 100 ? (
                              <span className="font-medium text-red-700 dark:text-red-400">100%</span>
                            ) : stop.obscuredPercentage > 0 ? (
                              <span className="text-amber-700 dark:text-amber-400">
                                {stop.obscuredPercentage}%
                              </span>
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-400">0%</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-500">
                            {stop.boundingBox.width}×{stop.boundingBox.height}
                          </td>
                          <td className="max-w-[240px] truncate px-4 py-2.5 font-mono text-[11px] text-slate-500">
                            {stop.selector}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {inventorySection === 'aria' && (
                  <pre className="max-h-[520px] overflow-auto p-5 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                    {ariaSnapshot || 'No ARIA snapshot captured for this scan.'}
                  </pre>
                )}

                {inventorySection === 'headings' && (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Level</th>
                        <th className="px-4 py-3">Heading text</th>
                        <th className="px-4 py-3">Selector</th>
                        <th className="px-4 py-3">Check</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {audit.inventory.headings.map((h, i) => (
                        <tr key={i} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-2.5 font-mono text-xs font-semibold tabular-nums">
                            h{h.level}
                          </td>
                          <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">
                            {h.text || '(empty heading)'}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{h.selector}</td>
                          <td className="px-4 py-2.5 text-xs">
                            {h.isEmpty ? (
                              <span className="font-medium text-red-700 dark:text-red-400">Empty</span>
                            ) : h.isSkippedLevel ? (
                              <span className="font-medium text-amber-700 dark:text-amber-400">Skipped level</span>
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-400">OK</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {inventorySection === 'landmarks' && (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Role</th>
                        <th className="px-4 py-3">Element</th>
                        <th className="px-4 py-3">Accessible label</th>
                        <th className="px-4 py-3 text-right">Headings</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {audit.inventory.landmarks.map((l, i) => (
                        <tr key={i}>
                          <td className="px-4 py-2.5 font-mono text-xs font-medium">{l.role}</td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-500">&lt;{l.tagName}&gt;</td>
                          <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{l.label || '—'}</td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{l.headingCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {inventorySection === 'images' && (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Source</th>
                        <th className="px-4 py-3">Alt text</th>
                        <th className="px-4 py-3">Dimensions</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {audit.inventory.images.map((img, i) => (
                        <tr key={i}>
                          <td className="max-w-[240px] truncate px-4 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                            {img.src}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-800 dark:text-slate-200">
                            {img.isDecorative ? 'Decorative (empty alt)' : img.alt ?? '(missing)'}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-500">
                            {img.hasDimensions ? 'Explicit' : 'Not set'}
                          </td>
                          <td className="px-4 py-2.5 text-xs">
                            {img.issue ? (
                              <span className="font-medium text-red-700 dark:text-red-400">{img.issue}</span>
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-400">OK</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {inventorySection === 'forms' && (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Control</th>
                        <th className="px-4 py-3">Label</th>
                        <th className="px-4 py-3">Method</th>
                        <th className="px-4 py-3">Autocomplete</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {audit.inventory.formControls.map((c, i) => (
                        <tr key={i}>
                          <td className="px-4 py-2.5 font-mono text-xs">{c.selector}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-800 dark:text-slate-200">
                            {c.label || '(missing)'}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{c.labelMethod}</td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{c.autocomplete || '—'}</td>
                          <td className="px-4 py-2.5 text-xs">
                            {c.issue ? (
                              <span className="font-medium text-amber-700 dark:text-amber-400">{c.issue}</span>
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-400">OK</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {inventorySection === 'links' && (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Link text</th>
                        <th className="px-4 py-3">Destination</th>
                        <th className="px-4 py-3">New tab</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {audit.inventory.links.map((lk, i) => (
                        <tr key={i}>
                          <td className="px-4 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                            {lk.text || '(empty)'}
                          </td>
                          <td className="max-w-[260px] truncate px-4 py-2.5 font-mono text-xs text-slate-500">
                            {lk.href}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-500">
                            {lk.opensNewTab ? (lk.hasNoopener ? 'Yes (safe)' : 'Yes (no rel)') : 'No'}
                          </td>
                          <td className="px-4 py-2.5 text-xs">
                            {lk.issue ? (
                              <span className="font-medium text-amber-700 dark:text-amber-400">{lk.issue}</span>
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-400">OK</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: HEADERS & METADATA */}
      {activeTab === 'headers' && (
        <div className="grid gap-6 md:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-slate-100">
              Document &amp; SEO metadata
            </h2>
            <dl className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
              {[
                ['Title', audit.inventory.title || '(missing)'],
                ['HTML lang', audit.inventory.lang || '(missing)'],
                ['Viewport', audit.inventory.viewport || '(missing)'],
                ['Meta description', audit.inventory.metaDescription || '(missing)'],
                ['Canonical URL', audit.inventory.canonicalUrl || '(missing)'],
                ['OpenGraph title', audit.inventory.hasOgTitle ? 'Present' : 'Missing'],
                ['Skip link', audit.inventory.hasSkipLink ? 'Detected' : 'Not detected'],
                ['Main landmark', audit.inventory.hasMainLandmark ? 'Present' : 'Missing'],
                ['Blocking head scripts', String(audit.inventory.renderBlockingScripts)],
                ['Stylesheets in head', String(audit.inventory.renderBlockingStyles)]
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2.5">
                  <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
                  <dd className="max-w-[60%] truncate text-right font-mono text-xs text-slate-900 dark:text-slate-100">
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-slate-100">
              HTTP security &amp; caching headers
            </h2>
            {audit.inventory.headers.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                HTTP headers are available only when scanning a live URL.
              </p>
            ) : (
              <dl className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
                {audit.inventory.headers.map((h) => (
                  <div key={h.name} className="space-y-1 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
                        {h.name}
                      </dt>
                      <dd
                        className={`text-xs font-medium ${
                          h.status === 'present'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : h.status === 'warning'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {h.status === 'present' ? 'Present' : 'Not sent'}
                      </dd>
                    </div>
                    {h.value && (
                      <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {h.value}
                      </p>
                    )}
                  </div>
                ))}
              </dl>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

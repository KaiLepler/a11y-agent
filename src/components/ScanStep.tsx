import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileCode2,
  FileJson,
  Globe,
  Loader2,
  MonitorPlay,
  Trash2,
  Upload
} from 'lucide-react';
import type { AuditRecord } from '../types/audit';
import { generatePlaywrightRunnerScript } from '../utils/playwrightRunnerGenerator';
import { downloadTextFile } from '../utils/storage';

type InputMode = 'playwright' | 'url' | 'html' | 'report';

interface ScanStepProps {
  onScanUrl: (url: string) => Promise<void>;
  onScanPlaywright: (url: string, maxTabSteps: number) => Promise<void>;
  onScanHtml: (html: string, label: string, url?: string) => Promise<void>;
  onImportReport: (rawJson: string) => void;
  onRunSample: () => Promise<void>;
  onRunPlaywrightSample: (maxTabSteps?: number) => Promise<void>;
  playwrightAvailable: boolean;
  savedAudits: AuditRecord[];
  onOpenSaved: (audit: AuditRecord) => void;
  onDeleteSaved: (id: string) => void;
  isLoading: boolean;
  error: string | null;
  onClearError: () => void;
}

export const ScanStep: React.FC<ScanStepProps> = ({
  onScanUrl,
  onScanPlaywright,
  onScanHtml,
  onImportReport,
  onRunSample,
  onRunPlaywrightSample,
  playwrightAvailable,
  savedAudits,
  onOpenSaved,
  onDeleteSaved,
  isLoading,
  error,
  onClearError
}) => {
  const [mode, setMode] = useState<InputMode>(playwrightAvailable ? 'playwright' : 'url');
  const [urlInput, setUrlInput] = useState('');
  const [pwUrlInput, setPwUrlInput] = useState('');
  const [maxTabStops, setMaxTabStops] = useState(40);
  const [showLocalKit, setShowLocalKit] = useState(false);
  const [kitRoutes, setKitRoutes] = useState('/');
  const [kitAuthPause, setKitAuthPause] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const [htmlInput, setHtmlInput] = useState('');
  const [htmlLabel, setHtmlLabel] = useState('');
  const [htmlUrl, setHtmlUrl] = useState('');
  const [reportInput, setReportInput] = useState('');
  const htmlFileRef = useRef<HTMLInputElement>(null);
  const jsonFileRef = useRef<HTMLInputElement>(null);

  const runnerScript = useMemo(
    () =>
      generatePlaywrightRunnerScript({
        targetUrl: pwUrlInput.trim() || 'http://localhost:3000',
        routes: kitRoutes.split(',').map((r) => r.trim()),
        maxTabStops,
        authPause: kitAuthPause
      }),
    [pwUrlInput, kitRoutes, maxTabStops, kitAuthPause]
  );

  const cliCommand =
    'npm install -D playwright @axe-core/playwright && npx playwright install chromium && node clearcheck-browser-audit.mjs';

  const handleModeChange = (next: InputMode) => {
    setMode(next);
    onClearError();
  };

  const handlePlaywrightSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwUrlInput.trim() || isLoading) return;
    await onScanPlaywright(pwUrlInput.trim(), maxTabStops);
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || isLoading) return;
    await onScanUrl(urlInput.trim());
  };

  const handleHtmlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!htmlInput.trim() || isLoading) return;
    await onScanHtml(htmlInput, htmlLabel.trim() || 'Pasted HTML Document', htmlUrl.trim() || undefined);
  };

  const handleReportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportInput.trim() || isLoading) return;
    onImportReport(reportInput);
  };

  const handleFileLoad = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'html' | 'report'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (target === 'html') {
        setHtmlInput(content);
        if (!htmlLabel) setHtmlLabel(file.name);
      } else {
        setReportInput(content);
      }
      onClearError();
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCopyCli = () => {
    void navigator.clipboard?.writeText(cliCommand);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1600);
  };

  const countOpenCriticalSerious = (audit: AuditRecord) =>
    audit.findings.filter(
      (f) => !f.resolved && (f.severity === 'critical' || f.severity === 'serious')
    ).length;

  return (
    <div className="mx-auto max-w-4xl space-y-12 py-8 md:py-14">
      <section className="space-y-4">
        <p className="text-sm font-medium text-[#0f5f6e] dark:text-[#38bdf8]">
          Playwright Browser Automation · WCAG 2.2 AA · VPAT 2.5Rev INT
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 md:text-5xl">
          Drive a real browser and leave only human checks for review
        </h1>
        <p className="max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
          Run headless Chromium with keyboard Tab traversal, focus visibility, sticky overlay
          obscuration, target size, text spacing, 320px reflow, and axe-core — or scan raw HTML and
          import local Playwright/axe/Lighthouse/EARL reports.
        </p>
      </section>

      <section
        aria-label="Choose scan input method"
        className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 md:p-8"
      >
        <div
          role="tablist"
          aria-label="Scan source"
          className="mb-6 inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'playwright'}
            onClick={() => handleModeChange('playwright')}
            className={`inline-flex items-center gap-2 whitespace-nowrap rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
              mode === 'playwright'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50'
            }`}
          >
            <MonitorPlay className="h-4 w-4" aria-hidden="true" />
            Real Browser (Playwright)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'url'}
            onClick={() => handleModeChange('url')}
            className={`inline-flex items-center gap-2 whitespace-nowrap rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
              mode === 'url'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50'
            }`}
          >
            <Globe className="h-4 w-4" aria-hidden="true" />
            Fast HTML URL
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'html'}
            onClick={() => handleModeChange('html')}
            className={`inline-flex items-center gap-2 whitespace-nowrap rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
              mode === 'html'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50'
            }`}
          >
            <FileCode2 className="h-4 w-4" aria-hidden="true" />
            Paste / Upload HTML
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'report'}
            onClick={() => handleModeChange('report')}
            className={`inline-flex items-center gap-2 whitespace-nowrap rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
              mode === 'report'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50'
            }`}
          >
            <FileJson className="h-4 w-4" aria-hidden="true" />
            Import JSON Report
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
          >
            <strong className="font-semibold">Unable to complete scan:</strong> {error}
          </div>
        )}

        {mode === 'playwright' && (
          <div className="space-y-5">
            <form onSubmit={handlePlaywrightSubmit} className="space-y-4">
              <div className="space-y-2">
                <label
                  htmlFor="pw-target-url"
                  className="block text-sm font-medium text-slate-900 dark:text-slate-100"
                >
                  Public website URL (executed in real headless Chromium)
                </label>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <input
                    id="pw-target-url"
                    type="text"
                    inputMode="url"
                    value={pwUrlInput}
                    onChange={(e) => setPwUrlInput(e.target.value)}
                    placeholder="https://example.org"
                    autoComplete="url"
                    spellCheck={false}
                    className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0f5f6e] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                    required
                  />
                  <div className="flex items-center gap-2">
                    <label htmlFor="max-tab-stops" className="sr-only">
                      Maximum Tab stops to walk
                    </label>
                    <input
                      id="max-tab-stops"
                      type="number"
                      min={5}
                      max={80}
                      value={maxTabStops}
                      onChange={(e) =>
                        setMaxTabStops(Math.max(5, Math.min(80, Number(e.target.value) || 40)))
                      }
                      title="Max Tab stops"
                      className="min-h-[44px] w-20 rounded-lg border border-slate-300 bg-white px-3 text-center font-mono text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={isLoading || !pwUrlInput.trim() || !playwrightAvailable}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0f5f6e] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0b4a56] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#38bdf8] dark:text-slate-950 dark:hover:bg-[#7dd3fc]"
                    >
                      {isLoading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          Running browser
                        </>
                      ) : (
                        <>
                          Run Playwright audit
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Automates rendered-DOM axe-core (including color contrast 1.4.3), keyboard Tab walk
                up to {maxTabStops} stops, skip link check (2.4.1), focus visible (2.4.7), sticky
                overlay obscuration (2.4.11), trap detection (2.1.2), 24×24px target size (2.5.8),
                W3C text spacing clipping (1.4.12), 320px reflow (1.4.10), and ARIA tree snapshot.
                Private/local network addresses are blocked for safety.
              </p>

              {!playwrightAvailable && (
                <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                  Headless Chromium is unavailable on this server. Download the local Playwright
                  runner below and import its JSON output.
                </p>
              )}
            </form>

            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                aria-expanded={showLocalKit}
                onClick={() => setShowLocalKit((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f5f6e] hover:underline dark:text-[#38bdf8]"
              >
                {showLocalKit ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Need to test localhost, VPN, or SSO-protected apps? Download local Playwright runner
              </button>

              {showLocalKit && (
                <div className="mt-4 space-y-4 rounded-lg bg-slate-50 p-4 dark:bg-slate-950">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label
                        htmlFor="kit-routes"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Starting route(s)
                      </label>
                      <input
                        id="kit-routes"
                        type="text"
                        value={kitRoutes}
                        onChange={(e) => setKitRoutes(e.target.value)}
                        placeholder="/"
                        className="min-h-[36px] w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <label className="flex items-center gap-2 self-end pb-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={kitAuthPause}
                        onChange={(e) => setKitAuthPause(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-[#0f5f6e]"
                      />
                      Pause browser open for manual SSO login
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Run command
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyCli}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0f5f6e] hover:underline dark:text-[#38bdf8]"
                      >
                        {copiedCmd ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Copy command
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="overflow-x-auto rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                      {cliCommand}
                    </pre>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Outputs <span className="font-mono">clearcheck-browser-report.json</span> for
                      import in the Import JSON Report tab.
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          'clearcheck-browser-audit.mjs',
                          runnerScript,
                          'text/javascript;charset=utf-8'
                        )
                      }
                      className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download clearcheck-browser-audit.mjs
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {mode === 'url' && (
          <form onSubmit={handleUrlSubmit} className="space-y-4">
            <div className="space-y-2">
              <label
                htmlFor="target-url"
                className="block text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                Public website URL
              </label>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  id="target-url"
                  type="text"
                  inputMode="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://example.org"
                  autoComplete="url"
                  spellCheck={false}
                  className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0f5f6e] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  required
                />
                <button
                  type="submit"
                  disabled={isLoading || !urlInput.trim()}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0f5f6e] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0b4a56] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#38bdf8] dark:text-slate-950 dark:hover:bg-[#7dd3fc]"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Scanning page
                    </>
                  ) : (
                    <>
                      Scan HTML
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Fast static HTML and HTTP security/cache header inspection without launching a
              browser. Client-side JavaScript is not executed; use Real Browser (Playwright) for
              SPAs, focus checks, contrast, target size, and 320px reflow.
            </p>
          </form>
        )}

        {mode === 'html' && (
          <form onSubmit={handleHtmlSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="html-label"
                  className="block text-sm font-medium text-slate-900 dark:text-slate-100"
                >
                  Page label
                </label>
                <input
                  id="html-label"
                  type="text"
                  value={htmlLabel}
                  onChange={(e) => setHtmlLabel(e.target.value)}
                  placeholder="Checkout page snapshot"
                  className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="html-url"
                  className="block text-sm font-medium text-slate-900 dark:text-slate-100"
                >
                  Reference URL (optional)
                </label>
                <input
                  id="html-url"
                  type="text"
                  value={htmlUrl}
                  onChange={(e) => setHtmlUrl(e.target.value)}
                  placeholder="https://app.example.org/checkout"
                  className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="html-source"
                  className="block text-sm font-medium text-slate-900 dark:text-slate-100"
                >
                  HTML source markup
                </label>
                <input
                  ref={htmlFileRef}
                  type="file"
                  accept=".html,.htm,text/html"
                  className="sr-only"
                  onChange={(e) => handleFileLoad(e, 'html')}
                />
                <button
                  type="button"
                  onClick={() => htmlFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[#0f5f6e] hover:underline dark:text-[#38bdf8]"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Upload .html file
                </button>
              </div>
              <textarea
                id="html-source"
                rows={8}
                value={htmlInput}
                onChange={(e) => setHtmlInput(e.target.value)}
                placeholder={'<!doctype html><html lang="en">...'}
                spellCheck={false}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                required
              />
            </div>

            <button
              type="submit"
              disabled={isLoading || !htmlInput.trim()}
              className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#0f5f6e] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0b4a56] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#38bdf8] dark:text-slate-950 dark:hover:bg-[#7dd3fc]"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Analyzing markup
                </>
              ) : (
                <>
                  Analyze HTML
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </form>
        )}

        {mode === 'report' && (
          <form onSubmit={handleReportSubmit} className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="report-json"
                  className="block text-sm font-medium text-slate-900 dark:text-slate-100"
                >
                  Paste Clearcheck Playwright, axe-core, Lighthouse LHR, or W3C EARL JSON
                </label>
                <input
                  ref={jsonFileRef}
                  type="file"
                  accept=".json,application/json"
                  className="sr-only"
                  onChange={(e) => handleFileLoad(e, 'report')}
                />
                <button
                  type="button"
                  onClick={() => jsonFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[#0f5f6e] hover:underline dark:text-[#38bdf8]"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Upload .json file
                </button>
              </div>
              <textarea
                id="report-json"
                rows={8}
                value={reportInput}
                onChange={(e) => setReportInput(e.target.value)}
                placeholder='{ "format": "clearcheck-playwright-v1", ... }  or  axe-core / Lighthouse LHR / EARL JSON'
                spellCheck={false}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                required
              />
            </div>

            <button
              type="submit"
              disabled={!reportInput.trim()}
              className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#0f5f6e] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0b4a56] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#38bdf8] dark:text-slate-950 dark:hover:bg-[#7dd3fc]"
            >
              Import and review
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Want to test the full workflow on the built-in civic transit fixture?
          </span>
          <div className="flex flex-wrap items-center gap-4">
            {playwrightAvailable && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void onRunPlaywrightSample(maxTabStops)}
                className="text-sm font-medium text-[#0f5f6e] hover:underline disabled:opacity-50 dark:text-[#38bdf8]"
              >
                Run Playwright browser sample
              </button>
            )}
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void onRunSample()}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline disabled:opacity-50 dark:text-slate-400 dark:hover:text-slate-100"
            >
              Quick static sample
            </button>
          </div>
        </div>
      </section>

      <section className="grid gap-8 border-t border-slate-200 pt-10 dark:border-slate-800 md:grid-cols-3">
        <div className="space-y-1.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            01. Real keyboard &amp; layout checks
          </h2>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Playwright tabs through rendered controls to verify focus rings, sticky header
            obscuration, 24×24px targets, text spacing overrides, and 320px reflow.
          </p>
        </div>
        <div className="space-y-1.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            02. Only human checks remain
          </h2>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Verified browser checks auto-fill the keyboard log. Screen-reader announcements,
            reading order judgment, and media/cognitive checks stay honestly marked pending.
          </p>
        </div>
        <div className="space-y-1.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            03. Ready-to-share compliance
          </h2>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Export VPAT 2.5Rev INT tables, EU EAA Accessibility Statements, W3C EARL JSON-LD,
            SARIF v2.1.0, and developer TODO checklists.
          </p>
        </div>
      </section>

      {savedAudits.length > 0 && (
        <section className="space-y-4 border-t border-slate-200 pt-10 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Recent local audits
          </h2>
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {savedAudits.map((item) => {
              const blockers = countOpenCriticalSerious(item);
              const dateStr = item.meta.scannedAt.slice(0, 10);
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => onOpenSaved(item)}
                      className="truncate text-left text-sm font-semibold text-slate-900 hover:text-[#0f5f6e] hover:underline dark:text-slate-100 dark:hover:text-[#38bdf8]"
                    >
                      {item.meta.targetLabel}
                    </button>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="tabular-nums">{dateStr}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{item.findings.length} findings</span>
                      {item.inventory.tabStops && item.inventory.tabStops.length > 0 && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="tabular-nums">{item.inventory.tabStops.length} tab stops</span>
                        </>
                      )}
                      <span aria-hidden="true"> · </span>
                      <span className={blockers > 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}>
                        {blockers > 0 ? `${blockers} critical/serious open` : '0 critical/serious open'}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenSaved(item)}
                      className="whitespace-nowrap rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Open audit
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete saved audit for ${item.meta.targetLabel}`}
                      onClick={() => onDeleteSaved(item.id)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

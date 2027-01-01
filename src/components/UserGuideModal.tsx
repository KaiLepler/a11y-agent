import React, { useEffect, useRef } from 'react';
import {
  CheckCircle2,
  Download,
  Filter,
  Globe,
  Keyboard,
  Sparkles,
  X
} from 'lucide-react';

interface UserGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  returnFocusRef: React.RefObject<HTMLButtonElement | null>;
}

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  isOpen,
  onClose,
  returnFocusRef
}) => {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeBtnRef.current?.focus();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      returnFocusRef.current?.focus();
    };
  }, [isOpen, onClose, returnFocusRef]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4 backdrop-blur-[2px] sm:items-center sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-guide-title"
        className="relative my-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5 dark:border-slate-800">
          <div className="space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Clearcheck · Quick Start &amp; Field Guide
            </p>
            <h2
              id="user-guide-title"
              className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50"
            >
              How to audit a website in minutes
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close user guide"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="max-h-[75vh] space-y-8 overflow-y-auto px-6 py-6 text-sm text-slate-700 dark:text-slate-300">
          {/* Section 1: 4-step workflow */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              1. The 4-step workflow
            </h3>
            <ol className="grid gap-3 sm:grid-cols-2">
              {[
                {
                  step: 'Step 1 · Scan Target',
                  body: 'Pick a live public URL with real Chromium (Playwright), paste HTML, import a JSON report, or run the built-in sample.'
                },
                {
                  step: 'Step 2 · Findings',
                  body: 'Review axe-core violations, behavioral checks, the real Tab-stop sequence, and the page’s ARIA accessibility tree.'
                },
                {
                  step: 'Step 3 · Manual Review',
                  body: 'Let Playwright pre-fill everything deterministic, filter down to what’s still pending, and optionally run Gemini AI pre-evaluation.'
                },
                {
                  step: 'Step 4 · Export Report',
                  body: 'Download VPAT® 2.5Rev INT, EU Accessibility Statement, EARL JSON-LD, SARIF, A11Y-TODO.md, or a11y-agentic-todo.md.'
                }
              ].map((item) => (
                <li
                  key={item.step}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <p className="font-mono text-xs font-semibold text-[#0f5f6e] dark:text-[#38bdf8]">
                    {item.step}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.body}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          {/* Section 2: Ways to scan */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-50">
              <Globe className="h-4 w-4 text-[#0f5f6e] dark:text-[#38bdf8]" aria-hidden="true" />
              2. Choose the right scan mode
            </h3>
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              <div className="p-4">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Real Browser (Playwright) — Recommended
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Loads the page in headless Chromium, executes JavaScript, runs axe-core, walks real Tab stops, checks 24×24px target size, W3C text spacing, 320px reflow, CSS color/background pairing, media/form/auth/drag applicability, and pre-fills 27+ conformity checklist items.
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Local Runner Script (for localhost, VPN, or SSO apps)
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Download <span className="font-mono">clearcheck-browser-audit.mjs</span> from the Scan screen, run it against an authenticated or internal URL on your machine, then upload the resulting JSON file into Clearcheck.
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Quick Static URL, HTML Paste, or Report Import
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Great for instant checks or importing existing <span className="font-mono">axe-core</span>, Lighthouse LHR, or W3C EARL JSON-LD reports into a single VPAT workbench.
                </p>
              </div>
            </div>
          </section>

          {/* Section 3: Filtering tips & tricks */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-50">
              <Filter className="h-4 w-4 text-[#0f5f6e] dark:text-[#38bdf8]" aria-hidden="true" />
              3. Tips &amp; tricks: isolate what needs human judgment
            </h3>
            <ul className="space-y-2.5 text-xs leading-relaxed">
              <li className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">WCAG 2.2 AA matrix:</strong>{' '}
                  Set the status dropdown to <strong>Not Evaluated</strong> to hide everything Playwright already verified, failed, or marked <strong>Not Applicable</strong> (such as video/audio criteria <span className="font-mono">1.2.x</span> / <span className="font-mono">1.4.2</span>, dragging <span className="font-mono">2.5.7</span>, login <span className="font-mono">3.3.8</span>, or <span className="font-mono">aria-label</span> overrides <span className="font-mono">2.5.3</span>).
                </span>
              </li>
              <li className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">Conformity checklist (75 items):</strong>{' '}
                  Filter by <strong>Still pending</strong> to jump straight to unverified items, or choose <strong>Human / AI judgment</strong> to focus on nuanced checks like <span className="font-mono">testID-071</span> (file format context) while skipping the 27 Playwright-automated checks.
                </span>
              </li>
              <li className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">Keyboard recording:</strong>{' '}
                  Focus visibility, traps, sticky obscuration, zoom/reflow, and target size are pre-filled from the live Tab walk. Typically only logical Tab order and real screen-reader speech announcements remain for you to tick off.
                </span>
              </li>
              <li className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">Zero false certification:</strong>{' '}
                  Clearcheck intentionally keeps qualitative checks like <span className="font-mono">1.4.1</span> (Use of Color), <span className="font-mono">2.2.1</span> (Timing Adjustable, unless meta refresh is present), <span className="font-mono">2.2.2</span> (Pause/Stop/Hide), and <span className="font-mono">3.1.2</span> (Language of Parts) as <strong>Not Evaluated</strong> until you confirm them.
                </span>
              </li>
            </ul>
          </section>

          {/* Section 4: AI pre-evaluation */}
          <section className="space-y-2.5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-50">
              <Sparkles className="h-4 w-4 text-[#0f5f6e] dark:text-[#38bdf8]" aria-hidden="true" />
              4. Optional AI semantic pre-evaluation
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              In <strong>Manual Review</strong>, click <strong>Pre-evaluate with AI</strong> to have Gemini Flash Lite review the remaining pending WCAG criteria and checklist items using a compact digest of your page’s DOM and ARIA snapshot. Every suggestion shows a verdict, confidence level, and one-line rationale—click <strong>Apply</strong> per row or <strong>Accept high-confidence</strong> when you agree. AI verdicts stay advisory and never silently overwrite your exports.
            </p>
          </section>

          {/* Section 5: Exports */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-50">
              <Download className="h-4 w-4 text-[#0f5f6e] dark:text-[#38bdf8]" aria-hidden="true" />
              5. Export-ready deliverables
            </h3>
            <div className="grid gap-2.5 text-xs sm:grid-cols-2">
              {[
                ['VPAT® 2.5Rev INT', 'Procurement-ready Markdown conformance report with honest Not Evaluated states.'],
                ['EU EAA Statement', 'European Accessibility Act / EN 301 549 statement draft.'],
                ['A11Y-TODO.md', 'Developer remediation checklist grouped by WCAG severity and selector.'],
                ['a11y-agentic-todo.md', 'Prioritized fixes so AI & browser-use agents can navigate the page reliably.'],
                ['W3C EARL JSON-LD', 'Machine-readable assertion graph for compliance archives and re-imports.'],
                ['SARIF', 'Static-analysis format compatible with GitHub and GitLab code scanning.']
              ].map(([name, desc]) => (
                <div
                  key={name}
                  className="rounded-lg border border-slate-200 px-3.5 py-2.5 dark:border-slate-800"
                >
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{name}</p>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-400">{desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Section 6: Handy note */}
          <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-4 text-xs text-slate-600 dark:bg-slate-950/60 dark:text-slate-400">
            <Keyboard className="mt-0.5 h-4 w-4 shrink-0 text-[#0f5f6e] dark:text-[#38bdf8]" aria-hidden="true" />
            <p>
              Audits are saved automatically in your browser’s local storage so you can pause and return anytime. Press <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">Esc</kbd> to close this guide.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-200 px-6 py-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[38px] items-center rounded-lg bg-[#0f5f6e] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#0b4a56] dark:bg-[#38bdf8] dark:text-slate-950 dark:hover:bg-[#7dd3fc]"
          >
            Got it, start auditing
          </button>
        </div>
      </div>
    </div>
  );
};

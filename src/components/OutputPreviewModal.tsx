import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';

interface OutputPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  filename: string;
  content: string;
  isMarkdown: boolean;
  mimeType: string;
  onDownload: () => void;
  returnFocusRef: React.RefObject<HTMLButtonElement | null>;
}

/**
 * Renders inline Markdown tokens (**bold**, *italic*, `code`, [label](https://...), and <br>)
 * as pure React nodes (zero dangerouslySetInnerHTML).
 */
function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Split literal <br> / <br/> markers used inside VPAT Markdown table cells first
  const segments = text.split(/<br\s*\/?>/gi);

  segments.forEach((segment, segIdx) => {
    if (segIdx > 0) {
      nodes.push(<br key={`${keyPrefix}-br-${segIdx}`} />);
    }

    const tokenRe =
      /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let tokenIdx = 0;

    while ((match = tokenRe.exec(segment)) !== null) {
      if (match.index > lastIndex) {
        nodes.push(segment.slice(lastIndex, match.index));
      }
      const raw = match[0];
      const k = `${keyPrefix}-${segIdx}-${tokenIdx++}`;

      if (raw.startsWith('`') && raw.endsWith('`')) {
        nodes.push(
          <code
            key={k}
            className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.88em] text-slate-800 dark:bg-slate-800 dark:text-slate-100"
          >
            {raw.slice(1, -1)}
          </code>
        );
      } else if (raw.startsWith('**') && raw.endsWith('**')) {
        nodes.push(
          <strong key={k} className="font-semibold text-slate-900 dark:text-slate-50">
            {raw.slice(2, -2)}
          </strong>
        );
      } else if (raw.startsWith('*') && raw.endsWith('*')) {
        nodes.push(
          <em key={k} className="italic">
            {raw.slice(1, -1)}
          </em>
        );
      } else if (match[2] && match[3]) {
        const href = match[3];
        if (/^https?:\/\//i.test(href)) {
          nodes.push(
            <a
              key={k}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0f5f6e] underline decoration-[#0f5f6e]/40 underline-offset-2 hover:decoration-[#0f5f6e] dark:text-[#38bdf8] dark:decoration-[#38bdf8]/40 dark:hover:decoration-[#38bdf8]"
            >
              {match[2]}
            </a>
          );
        } else {
          nodes.push(match[2]);
        }
      }

      lastIndex = tokenRe.lastIndex;
    }

    if (lastIndex < segment.length) {
      nodes.push(segment.slice(lastIndex));
    }
  });

  return nodes;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i++;
    } else if (ch === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function isTableSeparatorLine(line: string): boolean {
  const t = line.trim();
  if (!t.includes('|') || !t.includes('-')) return false;
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(t);
}

type Block =
  | { type: 'heading'; level: number; text: string }
  | { type: 'hr' }
  | { type: 'code'; lang: string; code: string }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'ul'; items: Array<{ text: string; checked?: boolean }> }
  | { type: 'ol'; items: string[] }
  | { type: 'paragraph'; text: string };

function parseMarkdownBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Heading
    const hMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      blocks.push({ type: 'heading', level: hMatch[1].length, text: hMatch[2] });
      i++;
      continue;
    }

    // GFM Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const bqLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        bqLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', lines: bqLines });
      continue;
    }

    // Unordered list / task list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: Array<{ text: string; checked?: boolean }> = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        const raw = lines[i].trim().replace(/^[-*+]\s+/, '');
        const taskMatch = raw.match(/^\[([ xX])\]\s+(.*)$/);
        if (taskMatch) {
          items.push({ text: taskMatch[2], checked: taskMatch[1].toLowerCase() === 'x' });
        } else {
          items.push({ text: raw });
        }
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (join consecutive plain lines)
    const paraLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s+|```|>|[-*+]\s+|\d+\.\s+|-{3,}$)/.test(lines[i].trim()) &&
      !(
        lines[i].trim().includes('|') &&
        i + 1 < lines.length &&
        isTableSeparatorLine(lines[i + 1])
      )
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}

function getStatusCellClass(text: string): string {
  const plain = text.replace(/\*/g, '').trim().toLowerCase();
  if (plain === 'supports' || plain === 'pass') {
    return 'font-semibold text-emerald-700 dark:text-emerald-400';
  }
  if (plain === 'partially supports') {
    return 'font-semibold text-amber-700 dark:text-amber-400';
  }
  if (plain === 'does not support' || plain === 'fail') {
    return 'font-semibold text-red-700 dark:text-red-400';
  }
  if (plain === 'not applicable' || plain === 'n/a') {
    return 'text-slate-500 dark:text-slate-400';
  }
  if (plain === 'not evaluated') {
    return 'font-medium text-slate-600 dark:text-slate-300';
  }
  return '';
}

export const OutputPreviewModal: React.FC<OutputPreviewModalProps> = ({
  isOpen,
  onClose,
  title,
  filename,
  content,
  isMarkdown,
  onDownload,
  returnFocusRef
}) => {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [copied, setCopied] = useState(false);

  const blocks = useMemo(
    () => (isMarkdown ? parseMarkdownBlocks(content) : []),
    [content, isMarkdown]
  );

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

  const handleCopy = () => {
    void navigator.clipboard?.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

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
        aria-labelledby="output-preview-title"
        className="relative my-auto flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="min-w-0 space-y-0.5">
            <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {filename} · {isMarkdown ? 'Formatted preview' : 'Structured output preview'}
            </p>
            <h2
              id="output-preview-title"
              className="truncate text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50"
            >
              {title}
            </h2>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 sm:px-8">
          {isMarkdown ? (
            <article className="mx-auto max-w-none space-y-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {blocks.map((block, idx) => {
                const key = `b-${idx}`;
                switch (block.type) {
                  case 'heading': {
                    if (block.level === 1) {
                      return (
                        <h1
                          key={key}
                          className="border-b border-slate-200 pb-2 text-2xl font-semibold tracking-tight text-slate-900 dark:border-slate-800 dark:text-slate-50"
                        >
                          {renderInlineMarkdown(block.text, key)}
                        </h1>
                      );
                    }
                    if (block.level === 2) {
                      return (
                        <h2
                          key={key}
                          className="pt-3 text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50"
                        >
                          {renderInlineMarkdown(block.text, key)}
                        </h2>
                      );
                    }
                    if (block.level === 3) {
                      return (
                        <h3
                          key={key}
                          className="pt-2 text-base font-semibold text-slate-900 dark:text-slate-100"
                        >
                          {renderInlineMarkdown(block.text, key)}
                        </h3>
                      );
                    }
                    return (
                      <h4
                        key={key}
                        className="pt-1 text-sm font-semibold text-slate-900 dark:text-slate-100"
                      >
                        {renderInlineMarkdown(block.text, key)}
                      </h4>
                    );
                  }
                  case 'hr':
                    return (
                      <hr key={key} className="my-4 border-slate-200 dark:border-slate-800" />
                    );
                  case 'code':
                    return (
                      <pre
                        key={key}
                        className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                      >
                        <code>{block.code}</code>
                      </pre>
                    );
                  case 'blockquote':
                    return (
                      <blockquote
                        key={key}
                        className="rounded-r-lg border-l-2 border-slate-300 bg-slate-50 px-4 py-2.5 text-xs leading-relaxed text-slate-600 dark:border-slate-600 dark:bg-slate-950/60 dark:text-slate-300"
                      >
                        {block.lines.map((line, lIdx) => (
                          <p key={`${key}-l-${lIdx}`}>{renderInlineMarkdown(line, `${key}-${lIdx}`)}</p>
                        ))}
                      </blockquote>
                    );
                  case 'ul':
                    return (
                      <ul key={key} className="space-y-1.5 pl-5 text-sm">
                        {block.items.map((item, iIdx) =>
                          typeof item.checked === 'boolean' ? (
                            <li
                              key={`${key}-i-${iIdx}`}
                              className="flex list-none items-start gap-2 -ml-5"
                            >
                              <input
                                type="checkbox"
                                checked={item.checked}
                                readOnly
                                tabIndex={-1}
                                aria-label={item.checked ? 'Completed item' : 'Open item'}
                                className="mt-1 h-3.5 w-3.5 rounded border-slate-300 accent-[#0f5f6e] dark:border-slate-600 dark:accent-[#38bdf8]"
                              />
                              <span className={item.checked ? 'line-through opacity-70' : ''}>
                                {renderInlineMarkdown(item.text, `${key}-${iIdx}`)}
                              </span>
                            </li>
                          ) : (
                            <li key={`${key}-i-${iIdx}`} className="list-disc">
                              {renderInlineMarkdown(item.text, `${key}-${iIdx}`)}
                            </li>
                          )
                        )}
                      </ul>
                    );
                  case 'ol':
                    return (
                      <ol key={key} className="list-decimal space-y-1.5 pl-5 text-sm">
                        {block.items.map((item, iIdx) => (
                          <li key={`${key}-o-${iIdx}`}>
                            {renderInlineMarkdown(item, `${key}-${iIdx}`)}
                          </li>
                        ))}
                      </ol>
                    );
                  case 'table':
                    return (
                      <div
                        key={key}
                        className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800"
                      >
                        <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                          <thead className="bg-slate-50 text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                            <tr>
                              {block.headers.map((h, hIdx) => (
                                <th
                                  key={`${key}-th-${hIdx}`}
                                  className="border-b border-slate-200 px-3.5 py-2.5 font-semibold dark:border-slate-800"
                                >
                                  {renderInlineMarkdown(h, `${key}-th-${hIdx}`)}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {block.rows.map((row, rIdx) => (
                              <tr
                                key={`${key}-tr-${rIdx}`}
                                className="align-top odd:bg-white even:bg-slate-50/40 dark:odd:bg-slate-900 dark:even:bg-slate-950/30"
                              >
                                {row.map((cell, cIdx) => {
                                  const statusClass = cIdx === 1 ? getStatusCellClass(cell) : '';
                                  return (
                                    <td
                                      key={`${key}-td-${rIdx}-${cIdx}`}
                                      className={`px-3.5 py-2.5 leading-relaxed ${statusClass}`}
                                    >
                                      {renderInlineMarkdown(cell, `${key}-td-${rIdx}-${cIdx}`)}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  case 'paragraph':
                    return (
                      <p key={key} className="leading-relaxed">
                        {renderInlineMarkdown(block.text, key)}
                      </p>
                    );
                }
              })}
            </article>
          ) : (
            <pre className="overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-5 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {content}
            </pre>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-6 py-3.5 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Press <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">Esc</kbd> to close preview
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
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
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0f5f6e] px-4 text-xs font-semibold text-white hover:bg-[#0b4a56] dark:bg-[#38bdf8] dark:text-slate-950 dark:hover:bg-[#7dd3fc]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download {filename}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

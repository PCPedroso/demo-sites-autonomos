import React, { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';

export interface MarkdownHeading {
  id: string;
  level: 1 | 2 | 3 | 4;
  text: string;
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 80);
}

export function extractMarkdownHeadings(markdown: string): MarkdownHeading[] {
  const headings: MarkdownHeading[] = [];
  const usedIds = new Map<string, number>();
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let inCodeBlock = false;

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    const match = /^(#{1,4})\s+(.+?)\s*$/.exec(line);
    if (!match) continue;

    const level = match[1].length as 1 | 2 | 3 | 4;
    const rawText = match[2].replace(/`/g, '').trim();
    const base = slugifyHeading(rawText) || `secao-${headings.length + 1}`;
    const prevCount = usedIds.get(base) ?? 0;
    usedIds.set(base, prevCount + 1);
    const id = prevCount > 0 ? `${base}-${prevCount + 1}` : base;

    headings.push({ id, level, text: rawText });
  }

  return headings;
}

function isSafeLinkHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#') || trimmed.startsWith('./') || trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: `code`, **bold**, [label](url), or *italic*
  const tokenRegex = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]]+\]\([^)]+\)|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${partIdx++}`;

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 font-mono text-[12px] text-emerald-800 dark:text-emerald-300 break-words"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-bold text-slate-900 dark:text-white">
          {renderInlineMarkdown(token.slice(2, -2), `${key}-b`)}
        </strong>,
      );
    } else if (token.startsWith('[') && token.includes('](') && token.endsWith(')')) {
      const splitIdx = token.indexOf('](');
      const label = token.slice(1, splitIdx);
      const href = token.slice(splitIdx + 2, -1).trim();
      if (isSafeLinkHref(href)) {
        const isExternal = href.startsWith('http://') || href.startsWith('https://');
        nodes.push(
          <a
            key={key}
            href={href}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer' : undefined}
            className="inline-flex items-center gap-0.5 font-semibold text-sky-700 dark:text-sky-400 underline decoration-sky-400/50 hover:decoration-sky-500 break-all"
          >
            <span>{label}</span>
            {isExternal && <ExternalLink className="w-3 h-3 shrink-0 inline" aria-hidden="true" />}
          </a>,
        );
      } else {
        nodes.push(<span key={key}>{label}</span>);
      }
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    } else {
      nodes.push(token);
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <div className="my-3 rounded-xl border border-slate-800 bg-[#0B1120] text-slate-100 overflow-hidden shadow-xs">
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900/90 border-b border-slate-800 text-[11px] text-slate-400">
        <span className="font-mono uppercase tracking-wider">
          {language || 'texto'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition-colors cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
              <span>Copiado</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" aria-hidden="true" />
              <span>Copiar</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs font-mono leading-relaxed whitespace-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

interface MarkdownViewerProps {
  markdown: string;
  highlightQuery?: string;
}

export function MarkdownViewer({ markdown, highlightQuery = '' }: MarkdownViewerProps) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const elements: React.ReactNode[] = [];
  const usedHeadingIds = new Map<string, number>();
  const normalizedQuery = highlightQuery.trim().toLowerCase();

  let i = 0;
  let blockKey = 0;

  const nextHeadingId = (rawText: string) => {
    const clean = rawText.replace(/`/g, '').trim();
    const base = slugifyHeading(clean) || `secao-${blockKey}`;
    const count = usedHeadingIds.get(base) ?? 0;
    usedHeadingIds.set(base, count + 1);
    return count > 0 ? `${base}-${count + 1}` : base;
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) {
        i += 1;
      }
      elements.push(
        <CodeBlock
          key={`code-${blockKey++}`}
          language={language}
          code={codeLines.join('\n')}
        />,
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      elements.push(
        <hr
          key={`hr-${blockKey++}`}
          className="my-6 border-t border-slate-200 dark:border-slate-800"
        />,
      );
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.+?)\s*$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const text = headingMatch[2];
      const id = nextHeadingId(text);
      const isMatch =
        normalizedQuery.length >= 2 && text.toLowerCase().includes(normalizedQuery);
      const highlightRing = isMatch
        ? 'bg-amber-100/80 dark:bg-amber-950/50 px-2 py-0.5 -mx-2 rounded-lg ring-1 ring-amber-300 dark:ring-amber-700'
        : '';

      if (level === 1) {
        elements.push(
          <h1
            key={`h-${blockKey++}`}
            id={id}
            className={`scroll-mt-24 text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white pb-2 border-b border-slate-200 dark:border-slate-800 ${highlightRing}`}
          >
            {renderInlineMarkdown(text, `h1-${blockKey}`)}
          </h1>,
        );
      } else if (level === 2) {
        elements.push(
          <h2
            key={`h-${blockKey++}`}
            id={id}
            className={`scroll-mt-24 mt-7 mb-2.5 text-lg font-bold tracking-tight text-slate-900 dark:text-emerald-300 pt-3 border-t border-slate-100 dark:border-slate-800/80 ${highlightRing}`}
          >
            {renderInlineMarkdown(text, `h2-${blockKey}`)}
          </h2>,
        );
      } else if (level === 3) {
        elements.push(
          <h3
            key={`h-${blockKey++}`}
            id={id}
            className={`scroll-mt-24 mt-5 mb-2 text-base font-bold text-slate-800 dark:text-slate-100 ${highlightRing}`}
          >
            {renderInlineMarkdown(text, `h3-${blockKey}`)}
          </h3>,
        );
      } else {
        elements.push(
          <h4
            key={`h-${blockKey++}`}
            id={id}
            className={`scroll-mt-24 mt-4 mb-1.5 text-sm font-bold text-slate-700 dark:text-slate-200 ${highlightRing}`}
          >
            {renderInlineMarkdown(text, `h4-${blockKey}`)}
          </h4>,
        );
      }
      i += 1;
      continue;
    }

    // Tables
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = parseTableRow(line);
      i += 2; // skip header & separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }

      elements.push(
        <div
          key={`tbl-${blockKey++}`}
          className="my-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800"
        >
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-800">
                {headers.map((head, hIdx) => (
                  <th
                    key={hIdx}
                    className="px-3 py-2.5 font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap"
                  >
                    {renderInlineMarkdown(head, `th-${blockKey}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#131C31]">
              {rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="hover:bg-slate-50 dark:hover:bg-[#1A2540]/60 transition-colors"
                >
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-3 py-2 text-slate-700 dark:text-slate-300 align-top leading-relaxed"
                    >
                      {renderInlineMarkdown(row[cIdx] ?? '', `td-${blockKey}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Blockquotes
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      elements.push(
        <blockquote
          key={`bq-${blockKey++}`}
          className="my-3 rounded-r-xl border-l-4 border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/25 px-4 py-3 text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed space-y-1.5"
        >
          {quoteLines.map((ql, idx) =>
            ql ? (
              <p key={idx}>{renderInlineMarkdown(ql, `bq-${blockKey}-${idx}`)}</p>
            ) : null,
          )}
        </blockquote>,
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: Array<{ indent: number; text: string }> = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const m = /^(\s*)[-*]\s+(.+)$/.exec(lines[i]);
        if (m) {
          items.push({ indent: m[1].length, text: m[2] });
        }
        i += 1;
      }
      elements.push(
        <ul
          key={`ul-${blockKey++}`}
          className="my-2.5 space-y-1.5 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed"
        >
          {items.map((item, idx) => (
            <li
              key={idx}
              className={`flex items-start gap-2 ${item.indent >= 2 ? 'ml-5' : 'ml-1'}`}
            >
              <span
                className="mt-1.5 w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-[#10B981] shrink-0"
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                {renderInlineMarkdown(item.text, `ul-${blockKey}-${idx}`)}
              </span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: Array<{ num: string; indent: number; text: string }> = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const m = /^(\s*)(\d+)\.\s+(.+)$/.exec(lines[i]);
        if (m) {
          items.push({ indent: m[1].length, num: m[2], text: m[3] });
        }
        i += 1;
      }
      elements.push(
        <ol
          key={`ol-${blockKey++}`}
          className="my-2.5 space-y-1.5 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed"
        >
          {items.map((item, idx) => (
            <li
              key={idx}
              className={`flex items-start gap-2 ${item.indent >= 2 ? 'ml-5' : 'ml-1'}`}
            >
              <span className="font-bold text-emerald-700 dark:text-[#10B981] tabular-nums shrink-0">
                {item.num}.
              </span>
              <span className="min-w-0 flex-1">
                {renderInlineMarkdown(item.text, `ol-${blockKey}-${idx}`)}
              </span>
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Paragraph (collect contiguous plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }

    if (paraLines.length > 0) {
      const combined = paraLines.join(' ');
      const isMatch =
        normalizedQuery.length >= 2 && combined.toLowerCase().includes(normalizedQuery);
      elements.push(
        <p
          key={`p-${blockKey++}`}
          className={`my-2 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed ${
            isMatch ? 'bg-amber-50/80 dark:bg-amber-950/30 rounded px-1.5 py-0.5 -mx-1.5' : ''
          }`}
        >
          {renderInlineMarkdown(combined, `p-${blockKey}`)}
        </p>,
      );
    } else {
      i += 1;
    }
  }

  return <div className="space-y-1">{elements}</div>;
}

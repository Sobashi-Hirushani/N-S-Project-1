import React, { useId } from 'react';
import { FileText, Calendar, Building, Users, Clock, AlertCircle, Pencil } from 'lucide-react';

interface DocumentPreviewRendererProps {
  content: string;
  className?: string;
  variant?: 'card' | 'paper';
  kindLabel?: string;
  changedSnippets?: string[];
  onEditClick?: () => void;
}

/**
 * Parses inline markdown: **bold**, *italic*, _italic_, ~~strike~~, `code`, and [links](url)
 */
function parseInlineMarkdown(text: string): React.ReactNode[] {
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*]+\*|(?<!\w)_[^_]+_(?!\w)|\[[^\]]+\]\([^)]+\))/g;
  const parts = text.split(regex);

  return parts.map((part, index) => {
    if (!part) return null;
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={index} className="sop-inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index} className="font-bold text-[var(--ink)]">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('~~') && part.endsWith('~~')) {
      return <del key={index} className="line-through text-[var(--muted)]">{part.slice(2, -2)}</del>;
    }
    if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) {
      return <em key={index} className="italic text-[var(--ink)]">{part.slice(1, -1)}</em>;
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const href = linkMatch[2].trim();
      const safeHref = /^https?:\/\/|^mailto:|^\//i.test(href) ? href : '#';
      return (
        <a
          key={index}
          href={safeHref}
          target={safeHref.startsWith('http') ? '_blank' : undefined}
          rel={safeHref.startsWith('http') ? 'noopener noreferrer' : undefined}
          className="sop-preview-link"
        >
          {linkMatch[1]}
        </a>
      );
    }
    return part;
  });
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i += 1;
    } else if (trimmed[i] === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += trimmed[i];
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseMarkdownTable(lines: string[]): { headers: string[]; rows: string[][] } | null {
  if (lines.length < 2) return null;
  if (!lines[0].includes('|')) return null;
  const separatorPattern = /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*\|?)?$/;
  if (!separatorPattern.test(lines[1].trim())) return null;

  const headers = splitTableRow(lines[0]);
  if (headers.length === 0) return null;

  const rows = lines.slice(2).map((rowLine) => {
    const cells = splitTableRow(rowLine);
    while (cells.length < headers.length) cells.push('');
    return cells.slice(0, headers.length);
  });

  return { headers, rows };
}

function isBlockHighlighted(blockText: string, changedSnippets?: string[]): boolean {
  if (!changedSnippets || changedSnippets.length === 0) return false;
  const normalizedBlock = blockText.toLowerCase();
  return changedSnippets.some((snippet) => {
    const clean = snippet.trim().toLowerCase();
    return clean.length >= 6 && normalizedBlock.includes(clean);
  });
}

interface MetadataItem {
  key: string;
  value: string;
}

/**
 * Dedicated SOP & Markdown Preview Renderer.
 * Formats headings, lists, blockquotes, links, inline formatting, and GFM tables
 * with zero raw Markdown symbols and optional diff highlighting.
 */
export default function DocumentPreviewRenderer({
  content,
  className = '',
  variant = 'card',
  kindLabel,
  changedSnippets,
  onEditClick,
}: DocumentPreviewRendererProps) {
  const compId = useId();

  if (!content || !content.trim()) {
    return (
      <div className={`p-6 text-center text-[var(--muted)] bg-[var(--surface)] border border-[var(--line)] rounded-xl ${className}`}>
        <FileText className="w-8 h-8 mx-auto mb-2 opacity-40 text-[var(--accent-ink)]" aria-hidden="true" />
        <p className="font-medium text-sm">No document text to display yet.</p>
        <p className="text-xs mt-1">Switch to Edit to add content.</p>
        {onEditClick && (
          <button
            type="button"
            onClick={onEditClick}
            className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-[var(--accent)] text-[var(--on-accent)]"
          >
            Edit text
          </button>
        )}
      </div>
    );
  }

  const rawBlocks = content.split(/\n{2,}/);

  let documentTitle = '';
  const metadataItems: MetadataItem[] = [];
  const bodyBlocks: string[] = [];

  let inHeaderSection = true;

  for (let i = 0; i < rawBlocks.length; i += 1) {
    const block = rawBlocks[i].trim();
    if (!block) continue;

    if (inHeaderSection && !documentTitle && block.startsWith('# ')) {
      documentTitle = block.replace(/^#\s+/, '').trim();
      continue;
    }

    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const isMetaBlock =
      lines.length > 0 &&
      lines.every((line) => /^(\*\*[^*]+:\*\*|[A-Za-z][A-Za-z\s]{1,28}:)\s*.+$/.test(line) && !line.includes('|'));

    if (inHeaderSection && isMetaBlock) {
      lines.forEach((line) => {
        const match = line.match(/^(\*\*([^*]+):\*\*|([A-Za-z][A-Za-z\s]+):)\s*(.+)$/);
        if (match) {
          const key = (match[2] || match[3]).trim();
          const value = match[4].replace(/^\*\*(.+)\*\*$/, '$1').trim();
          metadataItems.push({ key, value });
        }
      });
      continue;
    }

    if (block === '---' || block === '***') {
      inHeaderSection = false;
      continue;
    }

    inHeaderSection = false;
    bodyBlocks.push(block);
  }

  if (!documentTitle && bodyBlocks.length > 0 && bodyBlocks[0].startsWith('# ')) {
    documentTitle = bodyBlocks[0].replace(/^#\s+/, '').trim();
    bodyBlocks.shift();
  }

  const wrapperClass =
    variant === 'paper'
      ? `document-rendered-view sop-paper-surface ${className}`
      : `document-rendered-view bg-[var(--surface)] text-[var(--ink)] rounded-xl border border-[var(--line)] overflow-hidden shadow-xs ${className}`;

  return (
    <div className={wrapperClass} role="region" aria-label={kindLabel ? 'Formatted ' + kindLabel.toLowerCase() : 'Formatted document'}>
      {(documentTitle || metadataItems.length > 0) && (
        <div className="doc-header-banner p-5 md:p-7 border-b border-[var(--line)] bg-[var(--soft)]/45">
          {documentTitle && (
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[var(--accent-soft)] text-[var(--accent-ink)] border border-[var(--line)] mb-2">
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" /> {kindLabel ?? 'Document'}
                </span>
                <h1 className="text-xl md:text-2xl font-extrabold text-[var(--ink)] tracking-tight leading-snug">
                  {documentTitle}
                </h1>
              </div>

              {onEditClick && (
                <button
                  type="button"
                  onClick={onEditClick}
                  className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--accent-soft)] text-[var(--ink)] transition-colors inline-flex items-center gap-1.5"
                >
                  <Pencil size={13} aria-hidden="true" />
                  <span>Edit</span>
                </button>
              )}
            </div>
          )}

          {metadataItems.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-[var(--line)]/60 text-xs">
              {metadataItems.map((item, idx) => {
                const lowerKey = item.key.toLowerCase();
                let icon = <FileText className="w-3.5 h-3.5 text-[var(--accent-ink)] shrink-0" aria-hidden="true" />;
                if (lowerKey.includes('department')) {
                  icon = <Building className="w-3.5 h-3.5 text-[var(--accent-ink)] shrink-0" aria-hidden="true" />;
                } else if (lowerKey.includes('audience') || lowerKey.includes('role')) {
                  icon = <Users className="w-3.5 h-3.5 text-[var(--accent-ink)] shrink-0" aria-hidden="true" />;
                } else if (lowerKey.includes('date')) {
                  icon = <Calendar className="w-3.5 h-3.5 text-[var(--accent-ink)] shrink-0" aria-hidden="true" />;
                } else if (lowerKey.includes('review') || lowerKey.includes('cycle')) {
                  icon = <Clock className="w-3.5 h-3.5 text-[var(--accent-ink)] shrink-0" aria-hidden="true" />;
                }

                return (
                  <div
                    key={`${compId}-meta-${idx}`}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line)]"
                  >
                    {icon}
                    <div className="min-w-0">
                      <span className="text-[10px] uppercase font-bold text-[var(--muted)] block tracking-wider">
                        {item.key}
                      </span>
                      <span className="font-semibold text-xs text-[var(--ink)] truncate block" title={item.value}>
                        {item.value}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="doc-content-body p-5 md:p-8 space-y-5 text-sm md:text-[15px] leading-relaxed">
        {bodyBlocks.map((block, blockIndex) => {
          const lines = block.split('\n').map((l) => l.trimEnd()).filter(Boolean);
          if (lines.length === 0) return null;
          const highlighted = isBlockHighlighted(block, changedSnippets);
          const highlightCls = highlighted ? 'sop-diff-highlight' : '';

          if (lines.length === 1 && (lines[0] === '---' || lines[0] === '***')) {
            return <hr key={`${compId}-hr-${blockIndex}`} className="my-4 border-t border-[var(--line)]" />;
          }

          // Pure GFM Markdown Table
          const pureTable = parseMarkdownTable(lines);
          if (pureTable) {
            return (
              <div key={`${compId}-table-${blockIndex}`} className={`sop-table-scroll ${highlightCls}`}>
                <table className="sop-preview-table">
                  <thead>
                    <tr>
                      {pureTable.headers.map((header, hIdx) => (
                        <th key={hIdx} scope="col">
                          {parseInlineMarkdown(header)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pureTable.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx}>{parseInlineMarkdown(cell)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }

          if (lines.length === 1) {
            const line = lines[0];
            if (line.startsWith('#### ')) {
              return (
                <h4 key={`${compId}-h4-${blockIndex}`} className={`text-sm font-bold text-[var(--ink)] pt-1 ${highlightCls}`}>
                  {parseInlineMarkdown(line.slice(5))}
                </h4>
              );
            }
            if (line.startsWith('### ')) {
              return (
                <h3 key={`${compId}-h3-${blockIndex}`} className={`text-sm md:text-base font-bold text-[var(--accent-ink)] pt-1 ${highlightCls}`}>
                  {parseInlineMarkdown(line.slice(4))}
                </h3>
              );
            }
            if (line.startsWith('## ')) {
              return (
                <h2
                  key={`${compId}-h2-${blockIndex}`}
                  className={`text-base md:text-lg font-bold text-[var(--ink)] flex items-center gap-2 pt-2 pb-1.5 border-b border-[var(--line)] ${highlightCls}`}
                >
                  <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0" aria-hidden="true" />
                  <span>{parseInlineMarkdown(line.slice(3))}</span>
                </h2>
              );
            }
            if (line.startsWith('# ')) {
              return (
                <h2 key={`${compId}-h1b-${blockIndex}`} className={`text-lg font-extrabold text-[var(--ink)] pt-2 ${highlightCls}`}>
                  {parseInlineMarkdown(line.slice(2))}
                </h2>
              );
            }
            if (line.startsWith('> ')) {
              return (
                <div key={`${compId}-bq-${blockIndex}`} className={`sop-callout-box ${highlightCls}`}>
                  <AlertCircle className="w-4 h-4 text-[var(--accent-ink)] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{parseInlineMarkdown(line.slice(2))}</span>
                </div>
              );
            }
            if (/^\d+[.)]\s+\S/.test(line) && line.length < 100) {
              const numMatch = line.match(/^(\d+)[.)]\s+(.+)$/);
              return (
                <h3
                  key={`${compId}-sec-${blockIndex}`}
                  className={`text-base font-bold text-[var(--ink)] flex items-center gap-2 pt-3 pb-1 border-b border-[var(--line)] ${highlightCls}`}
                >
                  {numMatch && (
                    <span className="w-5 h-5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-ink)] text-xs font-bold inline-flex items-center justify-center border border-[var(--line)] shrink-0">
                      {numMatch[1]}
                    </span>
                  )}
                  <span>{parseInlineMarkdown(numMatch ? numMatch[2] : line)}</span>
                </h3>
              );
            }
          }

          if (lines.every((line) => /^[-*•]\s+/.test(line))) {
            return (
              <ul key={`${compId}-ul-${blockIndex}`} className={`space-y-2 pl-1 ${highlightCls}`}>
                {lines.map((line, liIndex) => {
                  const itemText = line.replace(/^[-*•]\s+/, '');
                  return (
                    <li key={liIndex} className="flex items-start gap-2.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] mt-2 shrink-0" aria-hidden="true" />
                      <span className="text-[var(--ink)] leading-relaxed">{parseInlineMarkdown(itemText)}</span>
                    </li>
                  );
                })}
              </ul>
            );
          }

          if (lines.every((line) => /^\d+[.)]\s+/.test(line))) {
            return (
              <ol key={`${compId}-ol-${blockIndex}`} className={`space-y-2 pl-1 ${highlightCls}`}>
                {lines.map((line, liIndex) => {
                  const match = line.match(/^(\d+)[.)]\s+(.+)$/);
                  const stepNum = match ? match[1] : String(liIndex + 1);
                  const stepText = match ? match[2] : line;
                  return (
                    <li key={liIndex} className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-[var(--soft)] text-[var(--accent-ink)] font-bold text-xs inline-flex items-center justify-center shrink-0 border border-[var(--line)] mt-0.5">
                        {stepNum}
                      </span>
                      <span className="text-[var(--ink)] leading-relaxed">{parseInlineMarkdown(stepText)}</span>
                    </li>
                  );
                })}
              </ol>
            );
          }

          const firstLine = lines[0];
          const isSectionHeading =
            firstLine.startsWith('# ') ||
            firstLine.startsWith('## ') ||
            firstLine.startsWith('### ') ||
            firstLine.startsWith('#### ') ||
            (/^\d+[.)]\s+\S/.test(firstLine) && firstLine.length < 100);

          const headingText = isSectionHeading ? firstLine : null;
          const bodyLines = isSectionHeading ? lines.slice(1) : lines;
          const trailingTable = bodyLines.length >= 2 ? parseMarkdownTable(bodyLines) : null;

          const isCallout = lines.some(
            (l) => l.startsWith('> ') || l.toLowerCase().startsWith('decision criteria:') || l.toLowerCase().startsWith('important:'),
          );

          return (
            <div
              key={`${compId}-block-${blockIndex}`}
              className={`space-y-2.5 ${isCallout ? 'sop-callout-panel' : ''} ${highlightCls}`}
            >
              {headingText && (
                <div>
                  {headingText.startsWith('## ') ? (
                    <h2 className="text-base md:text-lg font-bold text-[var(--ink)] flex items-center gap-2 pb-1.5 border-b border-[var(--line)]">
                      <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0" aria-hidden="true" />
                      <span>{parseInlineMarkdown(headingText.slice(3))}</span>
                    </h2>
                  ) : headingText.startsWith('### ') ? (
                    <h3 className="text-sm md:text-base font-bold text-[var(--accent-ink)]">
                      {parseInlineMarkdown(headingText.slice(4))}
                    </h3>
                  ) : headingText.startsWith('#### ') ? (
                    <h4 className="text-sm font-bold text-[var(--ink)]">
                      {parseInlineMarkdown(headingText.slice(5))}
                    </h4>
                  ) : /^\d+[.)]\s+\S/.test(headingText) ? (
                    <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2 pt-2 pb-1 border-b border-[var(--line)]">
                      {(() => {
                        const m = headingText.match(/^(\d+)[.)]\s+(.+)$/);
                        return (
                          <>
                            {m && (
                              <span className="w-5 h-5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-ink)] text-xs font-bold inline-flex items-center justify-center border border-[var(--line)] shrink-0">
                                {m[1]}
                              </span>
                            )}
                            <span>{parseInlineMarkdown(m ? m[2] : headingText)}</span>
                          </>
                        );
                      })()}
                    </h3>
                  ) : (
                    <h2 className="text-lg font-bold text-[var(--ink)]">{parseInlineMarkdown(headingText.replace(/^#\s+/, ''))}</h2>
                  )}
                </div>
              )}

              {trailingTable ? (
                <div className="sop-table-scroll">
                  <table className="sop-preview-table">
                    <thead>
                      <tr>
                        {trailingTable.headers.map((header, hIdx) => (
                          <th key={hIdx} scope="col">
                            {parseInlineMarkdown(header)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {trailingTable.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx}>{parseInlineMarkdown(cell)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                bodyLines.length > 0 && (
                  <div className="space-y-2">
                    {bodyLines.every((l) => /^[-*•]\s+/.test(l)) ? (
                      <ul className="space-y-2 pl-1">
                        {bodyLines.map((l, liIdx) => (
                          <li key={liIdx} className="flex items-start gap-2.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] mt-2 shrink-0" aria-hidden="true" />
                            <span className="text-[var(--ink)] leading-relaxed">{parseInlineMarkdown(l.replace(/^[-*•]\s+/, ''))}</span>
                          </li>
                        ))}
                      </ul>
                    ) : bodyLines.every((l) => /^\d+[.)]\s+/.test(l)) ? (
                      <ol className="space-y-2 pl-1">
                        {bodyLines.map((l, liIdx) => {
                          const match = l.match(/^(\d+)[.)]\s+(.+)$/);
                          return (
                            <li key={liIdx} className="flex items-start gap-2.5">
                              <span className="w-5 h-5 rounded-md bg-[var(--soft)] text-[var(--accent-ink)] font-bold text-xs inline-flex items-center justify-center shrink-0 border border-[var(--line)] mt-0.5">
                                {match ? match[1] : String(liIdx + 1)}
                              </span>
                              <span className="text-[var(--ink)] leading-relaxed">{parseInlineMarkdown(match ? match[2] : l)}</span>
                            </li>
                          );
                        })}
                      </ol>
                    ) : (
                      bodyLines.map((line, pIdx) => {
                        if (line.startsWith('> ')) {
                          return (
                            <div key={pIdx} className="sop-callout-box">
                              <AlertCircle className="w-4 h-4 text-[var(--accent-ink)] shrink-0 mt-0.5" aria-hidden="true" />
                              <span>{parseInlineMarkdown(line.slice(2))}</span>
                            </div>
                          );
                        }
                        return (
                          <p key={pIdx} className="text-[var(--ink)] leading-relaxed">
                            {parseInlineMarkdown(line)}
                          </p>
                        );
                      })
                    )}
                  </div>
                )
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

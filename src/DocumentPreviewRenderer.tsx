import React, { useId } from 'react';
import { FileText, Calendar, Building, Users, Clock, AlertCircle } from 'lucide-react';

interface DocumentPreviewRendererProps {
  content: string;
  className?: string;
  onEditClick?: () => void;
}

/**
 * Parses inline markdown: **bold**, *italic*, `code`, and [links](url)
 */
function parseInlineMarkdown(text: string): React.ReactNode[] {
  // Matches `code`, **bold**, *italic*, [link](url)
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  const parts = text.split(regex);

  return parts.map((part, index) => {
    if (!part) return null;
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={index} className="px-1.5 py-0.5 rounded bg-[var(--soft)] text-[var(--accent-ink)] font-mono text-xs border border-[var(--line)]">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index} className="font-bold text-[var(--ink)]">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return <em key={index} className="italic text-[var(--ink)]">{part.slice(1, -1)}</em>;
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={index}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--accent-ink)] font-semibold underline underline-offset-2 hover:opacity-80"
        >
          {linkMatch[1]}
        </a>
      );
    }
    return part;
  });
}

interface MetadataItem {
  key: string;
  value: string;
}

/**
 * Dedicated, executive-grade SOP and Markdown Preview Renderer.
 * Eliminates raw unparsed markdown symbols, creates clean metadata badges,
 * and formats section headers with high visual clarity and WCAG AA contrast.
 */
export default function DocumentPreviewRenderer({
  content,
  className = '',
  onEditClick,
}: DocumentPreviewRendererProps) {
  const compId = useId();

  if (!content || !content.trim()) {
    return (
      <div className={`p-6 text-center text-[var(--muted)] bg-[var(--surface)] border border-[var(--line)] rounded-xl ${className}`}>
        <FileText className="w-8 h-8 mx-auto mb-2 opacity-40 text-[var(--accent-ink)]" />
        <p className="font-medium text-sm">No document text to display yet.</p>
        <p className="text-xs mt-1">Switch to &ldquo;Edit text&rdquo; or use the step-by-step cooking guide to generate your SOP.</p>
        {onEditClick && (
          <button
            type="button"
            onClick={onEditClick}
            className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-[var(--accent)] text-[var(--on-accent)]"
          >
            Start Editing
          </button>
        )}
      </div>
    );
  }

  // Pre-process content into blocks split by 2+ newlines
  const rawBlocks = content.split(/\n{2,}/);

  let documentTitle = '';
  const metadataItems: MetadataItem[] = [];
  const bodyBlocks: string[] = [];

  // Parse header and metadata from beginning of document
  let inHeaderSection = true;

  for (let i = 0; i < rawBlocks.length; i++) {
    const block = rawBlocks[i].trim();
    if (!block) continue;

    // Check if this block is the main title: starts with # or # Standard Operating Procedure
    if (inHeaderSection && !documentTitle && block.startsWith('# ')) {
      documentTitle = block.replace(/^#\s+/, '').trim();
      continue;
    }

    // Check if block contains metadata pairs (**Key:** Value or Key: Value)
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const isMetaBlock = lines.every((line) =>
      /^(\*\*[^*]+:\*\*|[A-Za-z\s]+:)\s*.+$/.test(line)
    );

    if (inHeaderSection && isMetaBlock) {
      lines.forEach((line) => {
        const match = line.match(/^(\*\*([^*]+):\*\*|([A-Za-z\s]+):)\s*(.+)$/);
        if (match) {
          const key = (match[2] || match[3]).trim();
          const value = match[4].trim();
          metadataItems.push({ key, value });
        }
      });
      continue;
    }

    // Check if block is a divider ---
    if (block === '---' || block === '***') {
      inHeaderSection = false;
      continue;
    }

    // After divider or non-meta block, the rest is body content
    inHeaderSection = false;
    bodyBlocks.push(block);
  }

  // If no explicit # title was found, check if first body block is a title
  if (!documentTitle && bodyBlocks.length > 0 && bodyBlocks[0].startsWith('# ')) {
    documentTitle = bodyBlocks[0].replace(/^#\s+/, '').trim();
    bodyBlocks.shift();
  }

  return (
    <div
      className={`document-rendered-view bg-[var(--surface)] text-[var(--ink)] rounded-xl border border-[var(--line)] overflow-hidden shadow-xs ${className}`}
      style={{ backgroundColor: 'var(--surface)', color: 'var(--ink)' }}
      role="region"
      aria-label="Executive Formatted SOP Document"
    >
      {/* Executive Header Banner */}
      {(documentTitle || metadataItems.length > 0) && (
        <div className="doc-header-banner p-4 md:p-5 border-b border-[var(--line)] bg-[var(--soft)]/50">
          {documentTitle && (
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-[var(--accent-soft)] text-[var(--accent-ink)] border border-[var(--line)] mb-1.5">
                  <FileText className="w-3 h-3" /> Standard Operating Procedure
                </span>
                <h1 className="text-base md:text-xl font-extrabold text-[var(--ink)] tracking-tight leading-snug">
                  {documentTitle}
                </h1>
              </div>

              {onEditClick && (
                <button
                  type="button"
                  onClick={onEditClick}
                  className="shrink-0 text-xs font-semibold px-2.5 py-1 rounded-md border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--accent-soft)] text-[var(--ink)] transition-colors flex items-center gap-1"
                  title="Switch to editor"
                >
                  ✏️ Edit
                </button>
              )}
            </div>
          )}

          {/* Metadata Badges Grid */}
          {metadataItems.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-[var(--line)]/60 text-xs">
              {metadataItems.map((item, idx) => {
                const lowerKey = item.key.toLowerCase();
                let icon = <FileText className="w-3.5 h-3.5 text-[var(--accent-ink)] shrink-0" />;
                if (lowerKey.includes('department')) {
                  icon = <Building className="w-3.5 h-3.5 text-blue-500 shrink-0" />;
                } else if (lowerKey.includes('audience') || lowerKey.includes('role')) {
                  icon = <Users className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
                } else if (lowerKey.includes('date')) {
                  icon = <Calendar className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
                } else if (lowerKey.includes('review') || lowerKey.includes('cycle')) {
                  icon = <Clock className="w-3.5 h-3.5 text-purple-500 shrink-0" />;
                }

                return (
                  <div
                    key={`${compId}-meta-${idx}`}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] shadow-2xs"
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

      {/* Document Body Sections */}
      <div className="doc-content-body p-4 md:p-6 space-y-5 text-xs md:text-sm leading-relaxed">
        {bodyBlocks.map((block, blockIndex) => {
          const lines = block.split('\n').map((l) => l.trimEnd()).filter(Boolean);
          if (lines.length === 0) return null;

          // Single Divider
          if (lines.length === 1 && (lines[0] === '---' || lines[0] === '***')) {
            return <hr key={`${compId}-hr-${blockIndex}`} className="my-4 border-t border-[var(--line)]" />;
          }

          // Heading line alone
          if (lines.length === 1) {
            const line = lines[0];
            if (line.startsWith('## ')) {
              return (
                <h2
                  key={`${compId}-h2-${blockIndex}`}
                  className="text-sm md:text-base font-bold text-[var(--ink)] flex items-center gap-2 pt-2 pb-1 border-b border-[var(--line)]"
                >
                  <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0" />
                  <span>{parseInlineMarkdown(line.slice(3))}</span>
                </h2>
              );
            }
            if (line.startsWith('### ')) {
              return (
                <h3 key={`${compId}-h3-${blockIndex}`} className="text-xs md:text-sm font-bold text-[var(--accent-ink)] pt-1">
                  {parseInlineMarkdown(line.slice(4))}
                </h3>
              );
            }
            // Numbered section e.g. "1. Purpose & Objectives"
            if (/^\d+[.)]\s+\S/.test(line) && line.length < 100) {
              const numMatch = line.match(/^(\d+)[.)]\s+(.+)$/);
              return (
                <h3
                  key={`${compId}-sec-${blockIndex}`}
                  className="text-sm md:text-base font-bold text-[var(--ink)] flex items-center gap-2 pt-3 pb-1 border-b border-[var(--line)]"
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

          // Pure Bullet List
          if (lines.every((line) => /^[-*•]\s+/.test(line))) {
            return (
              <ul key={`${compId}-ul-${blockIndex}`} className="space-y-1.5 pl-1">
                {lines.map((line, liIndex) => {
                  const itemText = line.replace(/^[-*•]\s+/, '');
                  return (
                    <li key={liIndex} className="flex items-start gap-2.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] mt-2 shrink-0" />
                      <span className="text-[var(--ink)] leading-normal">{parseInlineMarkdown(itemText)}</span>
                    </li>
                  );
                })}
              </ul>
            );
          }

          // Pure Numbered Step List
          if (lines.every((line) => /^\d+[.)]\s+/.test(line))) {
            return (
              <ol key={`${compId}-ol-${blockIndex}`} className="space-y-2 pl-1">
                {lines.map((line, liIndex) => {
                  const match = line.match(/^(\d+)[.)]\s+(.+)$/);
                  const stepNum = match ? match[1] : String(liIndex + 1);
                  const stepText = match ? match[2] : line;
                  return (
                    <li key={liIndex} className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-[var(--soft)] text-[var(--accent-ink)] font-bold text-xs inline-flex items-center justify-center shrink-0 border border-[var(--line)]">
                        {stepNum}
                      </span>
                      <span className="text-[var(--ink)] leading-normal pt-0.5">{parseInlineMarkdown(stepText)}</span>
                    </li>
                  );
                })}
              </ol>
            );
          }

          // Block with heading + body lines
          const firstLine = lines[0];
          const isSectionHeading =
            firstLine.startsWith('# ') ||
            firstLine.startsWith('## ') ||
            firstLine.startsWith('### ') ||
            (/^\d+[.)]\s+\S/.test(firstLine) && firstLine.length < 100);

          const headingText = isSectionHeading ? firstLine : null;
          const bodyLines = isSectionHeading ? lines.slice(1) : lines;

          // Check if block is a callout / note / decision block
          const isCallout =
            lines.some((l) => l.startsWith('> ') || l.toLowerCase().startsWith('decision criteria:') || l.toLowerCase().startsWith('important:'));

          return (
            <div
              key={`${compId}-block-${blockIndex}`}
              className={`space-y-2 ${isCallout ? 'p-3 rounded-lg bg-[var(--soft)] border border-[var(--line)]' : ''}`}
            >
              {headingText && (
                <div>
                  {headingText.startsWith('## ') ? (
                    <h2 className="text-sm md:text-base font-bold text-[var(--ink)] flex items-center gap-2 pb-1 border-b border-[var(--line)]">
                      <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0" />
                      <span>{parseInlineMarkdown(headingText.slice(3))}</span>
                    </h2>
                  ) : headingText.startsWith('### ') ? (
                    <h3 className="text-xs md:text-sm font-bold text-[var(--accent-ink)]">
                      {parseInlineMarkdown(headingText.slice(4))}
                    </h3>
                  ) : /^\d+[.)]\s+\S/.test(headingText) ? (
                    <h3 className="text-sm md:text-base font-bold text-[var(--ink)] flex items-center gap-2 pt-2 pb-1 border-b border-[var(--line)]">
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
                    <h3 className="text-sm font-bold text-[var(--ink)]">{parseInlineMarkdown(headingText.replace(/^#\s+/, ''))}</h3>
                  )}
                </div>
              )}

              {/* Render remaining body lines */}
              {bodyLines.length > 0 && (
                <div className="space-y-1.5">
                  {bodyLines.every((l) => /^[-*•]\s+/.test(l)) ? (
                    <ul className="space-y-1.5 pl-1">
                      {bodyLines.map((l, liIdx) => (
                        <li key={liIdx} className="flex items-start gap-2.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] mt-2 shrink-0" />
                          <span className="text-[var(--ink)] leading-normal">{parseInlineMarkdown(l.replace(/^[-*•]\s+/, ''))}</span>
                        </li>
                      ))}
                    </ul>
                  ) : bodyLines.every((l) => /^\d+[.)]\s+/.test(l)) ? (
                    <ol className="space-y-2 pl-1">
                      {bodyLines.map((l, liIdx) => {
                        const match = l.match(/^(\d+)[.)]\s+(.+)$/);
                        return (
                          <li key={liIdx} className="flex items-start gap-2.5">
                            <span className="w-5 h-5 rounded-md bg-[var(--soft)] text-[var(--accent-ink)] font-bold text-xs inline-flex items-center justify-center shrink-0 border border-[var(--line)]">
                              {match ? match[1] : String(liIdx + 1)}
                            </span>
                            <span className="text-[var(--ink)] leading-normal pt-0.5">
                              {parseInlineMarkdown(match ? match[2] : l)}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    bodyLines.map((line, pIdx) => {
                      if (line.startsWith('> ')) {
                        return (
                          <div
                            key={pIdx}
                            className="flex items-start gap-2 p-2.5 rounded-md bg-[var(--surface)] border-l-4 border-[var(--accent)] text-xs text-[var(--ink)] my-1 shadow-2xs"
                          >
                            <AlertCircle className="w-4 h-4 text-[var(--accent-ink)] shrink-0 mt-0.5" />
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
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

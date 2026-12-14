export type TemplateSaveMode = 'draft' | 'pdf';
export type DocumentSaveAction = 'draft' | 'needs-review' | 'approved' | 'pdf';

export function resolveTemplateSaveGate({
  mode,
  unfilledPlaceholders,
  uncheckedAiKeys,
}: {
  mode: TemplateSaveMode;
  unfilledPlaceholders: readonly string[];
  uncheckedAiKeys: readonly string[];
}): 'none' | 'unfilled' | 'ai-review' {
  // Saving a draft must never trigger placeholder or AI-review prompts.
  if (mode === 'draft') return 'none';
  if (unfilledPlaceholders.length > 0) return 'unfilled';
  if (uncheckedAiKeys.length > 0) return 'ai-review';
  return 'none';
}

export function resolveDocumentSaveGate({
  action,
  unfilledPlaceholders,
}: {
  action: DocumentSaveAction;
  unfilledPlaceholders: readonly string[];
}): 'none' | 'unfilled' {
  // Only approval and PDF export prompt before proceeding.
  if (action !== 'approved' && action !== 'pdf') return 'none';
  return unfilledPlaceholders.length > 0 ? 'unfilled' : 'none';
}

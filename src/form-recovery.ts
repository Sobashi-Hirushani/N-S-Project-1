export type StorageLike = Pick<Storage, 'setItem' | 'removeItem'>;

export interface RecoveryWriteResult {
  tabSaved: boolean;
  localSaved: boolean;
  hasRecoveryCopy: boolean;
  anyWriteFailed: boolean;
}

export function safeStorageWrite(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  key: string,
  value: string,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function persistRecoveryCopy({
  session,
  local,
  key,
  legacyKey,
  value,
}: {
  session?: StorageLike | null;
  local?: StorageLike | null;
  key: string;
  legacyKey?: string;
  value: string;
}): RecoveryWriteResult {
  const tabSaved = safeStorageWrite(session, key, value);
  if (tabSaved && legacyKey && session) {
    try {
      session.removeItem(legacyKey);
    } catch {
      /* ignore cleanup errors */
    }
  }
  const localSaved = safeStorageWrite(local, key, value);
  return {
    tabSaved,
    localSaved,
    hasRecoveryCopy: tabSaved || localSaved,
    anyWriteFailed: !tabSaved || !localSaved,
  };
}

export function storageFailureWarning({
  tabSaved,
  localSaved,
}: {
  tabSaved: boolean;
  localSaved: boolean;
}): string {
  if (!tabSaved && !localSaved) {
    return 'Browser storage is full or disabled, so automatic draft recovery is unavailable. Keep this tab open until you save.';
  }
  if (!tabSaved) {
    return 'Tab recovery storage is unavailable. Keep your draft saved regularly.';
  }
  if (!localSaved) {
    return 'Cross-tab recovery storage is full or disabled; this tab still holds a temporary copy. Save your draft before closing this tab.';
  }
  return '';
}

export function shouldWarnBeforeUnload({
  hasUnsavedChanges,
  hasRecoveryCopy,
}: {
  hasUnsavedChanges: boolean;
  hasRecoveryCopy: boolean;
}): boolean {
  return Boolean(hasUnsavedChanges && !hasRecoveryCopy);
}

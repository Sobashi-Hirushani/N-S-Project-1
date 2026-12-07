export async function migrateDocumentLibrary(db) {
  const [existing] = await db.execute(
    "SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='documents' AND column_name='archived_at'",
  );
  if (!existing.length) {
    await db.query('ALTER TABLE documents ADD COLUMN archived_at TIMESTAMP NULL, ADD INDEX documents_workspace_archive_updated (workspace_id, archived_at, updated_at)');
  }
}

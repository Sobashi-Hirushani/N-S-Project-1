export async function migrateMemoryProfiles(db) {
  const [existing] = await db.execute(
    "SELECT column_name AS name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='memory_profiles'",
  );
  const columns = new Set(existing.map(({ name }) => name));
  const additions = [
    ['profile_type', "VARCHAR(16) NOT NULL DEFAULT 'general'"],
    ['context', 'JSON NULL'],
    ['revision', 'INT UNSIGNED NOT NULL DEFAULT 0'],
  ].filter(([name]) => !columns.has(name));
  if (additions.length) {
    await db.query('ALTER TABLE memory_profiles ' + additions.map(([name, definition]) => 'ADD COLUMN ' + name + ' ' + definition).join(', '));
  }
}

export async function migrateInvitationManagement(db) {
  const [existing] = await db.execute(
    "SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='team_invites' AND column_name='public_id'",
  );
  if (!existing.length) await db.query('ALTER TABLE team_invites ADD COLUMN public_id CHAR(36) NULL UNIQUE');
  await db.query('UPDATE team_invites SET public_id=UUID() WHERE public_id IS NULL');
}

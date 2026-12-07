export function mountPrivacy({ app, db, authenticated }) {
  app.get('/api/auth/privacy', authenticated, (req, res) => res.json({ allowGemini: req.account.allowGemini }));

  app.put('/api/auth/privacy', authenticated, async (req, res) => {
    const { allowGemini } = req.body ?? {};
    if (typeof allowGemini !== 'boolean') return res.status(400).json({ error: 'Choose a valid Gemini preference.' });
    await db.execute(
      'INSERT INTO account_privacy (account_id, allow_gemini) VALUES (?, ?) ON DUPLICATE KEY UPDATE allow_gemini=?',
      [req.account.id, allowGemini, allowGemini],
    );
    return res.json({ allowGemini });
  });
}

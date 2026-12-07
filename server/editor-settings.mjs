import { PNG } from 'pngjs';
import express from 'express';

export const parseLogo = express.raw({ type: 'image/png', limit: '128kb' });

export function cleanLogo(image) {
  if (!Buffer.isBuffer(image) || image.length < 24 ||
      !image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
      !image.readUInt32BE(16) || !image.readUInt32BE(20) || image.readUInt32BE(16) > 512 || image.readUInt32BE(20) > 512) {
    throw new Error('Use a PNG logo no larger than 512 × 512 and 128 KB.');
  }
  try { return PNG.sync.write(PNG.sync.read(image)); }
  catch { throw new Error('The PNG could not be decoded.'); }
}

export function mountEditorSettings({ workspace, db, requireWriteAccess, getLimits }) {
  workspace.put('/brand/logo', requireWriteAccess, parseLogo, async (req, res) => {
    const id = req.workspace.id;
    if (req.workspace.role !== 'owner' || !(await getLimits(id)).brand) return res.sendStatus(403);
    let clean;
    try { clean = cleanLogo(req.body); }
    catch (error) { return res.status(400).json({ error: error.message }); }
    await db.execute('INSERT INTO workspace_logos VALUES (?, ?) ON DUPLICATE KEY UPDATE png=?', [id, clean, clean]);
    res.sendStatus(204);
  });

  workspace.delete('/brand/logo', requireWriteAccess, async (req, res) => {
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    await db.execute('DELETE FROM workspace_logos WHERE workspace_id=?', [req.workspace.id]);
    res.sendStatus(204);
  });
}

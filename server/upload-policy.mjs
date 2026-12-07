import commercial from '../config/commercial.json' with { type: 'json' };

const tierDefaults = commercial.plannedUploadMegabytes;

export function readUploadPolicy(env = {}) {
  const enabled = env.TIERED_UPLOADS_ENABLED === 'true';
  const tiers = {};
  for (const [plan, fallback] of Object.entries(tierDefaults)) {
    const name = 'UPLOAD_LIMIT_' + plan.toUpperCase() + '_MB';
    const value = env[name] ?? String(fallback);
    if (!/^(?:[2-9]|[1-9][0-9]|100)$/.test(value)) throw new Error(name + ' must be 2 to 100 MB.');
    tiers[plan] = Number(value);
  }
  return {
    limitFor(limits) { return enabled ? (tiers[limits.id] ?? commercial.uploadMegabytes) : commercial.uploadMegabytes; },
    tempDir: env.UPLOAD_TEMP_DIR || undefined,
  };
}

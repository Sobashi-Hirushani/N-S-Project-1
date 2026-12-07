import { rateLimit } from 'express-rate-limit';

export function resourceRateLimit(limit) {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: 'Too many requests. Try again in a minute.' }),
  });
}

export function boundedOperation(limit) {
  let active = 0;
  return (handler) => async (req, res) => {
    if (active >= limit) {
      return res.set('Retry-After', '5').status(503).json({ error: 'This operation is busy. Try again shortly.' });
    }
    active += 1;
    try {
      return await handler(req, res);
    } finally {
      active -= 1;
    }
  };
}

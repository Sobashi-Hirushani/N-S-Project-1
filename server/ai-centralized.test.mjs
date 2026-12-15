import test from 'node:test';
import { createMockDb } from './mock-db.mjs';
import assert from 'node:assert/strict';
import { readAiConfig, formatAiError, fillTemplate, editDocument } from './aiService.js';
import { generateReportDraft, mountDrafting } from './drafting.mjs';

test('AI Centralization: Configuration strictly via environment, no hardcoded fallback', () => {
  const emptyEnv = {};
  const unconfigured = readAiConfig(emptyEnv);
  assert.equal(unconfigured.status, 'no_server_key');
  assert.equal(unconfigured.isConfigured, false);
  assert.equal(unconfigured.key, '');
  assert.equal(unconfigured.model, '');

  const keyOnly = readAiConfig({ GEMINI_API_KEY: 'test-key' });
  assert.equal(keyOnly.status, 'missing_model');
  assert.equal(keyOnly.isConfigured, false);
  assert.equal(keyOnly.key, 'test-key');
  assert.equal(keyOnly.model, '');

  const modelOnly = readAiConfig({ GEMINI_MODEL: 'gemini-3.5-flash-lite' });
  assert.equal(modelOnly.status, 'no_server_key');
  assert.equal(modelOnly.isConfigured, false);

  const fullyConfigured = readAiConfig({ GEMINI_API_KEY: 'test-key', GEMINI_MODEL: 'gemini-3.5-flash-lite' });
  assert.equal(fullyConfigured.status, 'ready');
  assert.equal(fullyConfigured.isConfigured, true);
  assert.equal(fullyConfigured.key, 'test-key');
  assert.equal(fullyConfigured.model, 'gemini-3.5-flash-lite');
});

test('AI Centralization: formatAiError maps all failure modes to safe user messages', () => {
  // Missing key
  assert.deepEqual(formatAiError(new Error('Gemini API key is not configured.')), {
    status: 503,
    error: "AI isn't set up on this server (GEMINI_API_KEY is not configured).",
    code: 'no_server_key',
  });

  // Missing model
  assert.deepEqual(formatAiError(new Error('Gemini model is not configured.')), {
    status: 503,
    error: "AI isn't set up on this server (GEMINI_MODEL is not configured).",
    code: 'missing_model',
  });

  // Bad key / 403 / 400 API_KEY_INVALID
  assert.deepEqual(formatAiError({ status: 403, message: 'PERMISSION_DENIED: API key expired' }), {
    status: 502,
    error: 'AI key is unauthorized or invalid. Check server configuration.',
    code: 'invalid_key',
  });

  // Bad model / 404 NOT_FOUND
  assert.deepEqual(formatAiError({ status: 404, message: 'NOT_FOUND: models/gemini-old is not found' }), {
    status: 502,
    error: 'Configured AI model was not found or is unsupported by the provider.',
    code: 'invalid_model',
  });

  // 429 Busy / RESOURCE_EXHAUSTED
  assert.deepEqual(formatAiError({ status: 429, message: 'RESOURCE_EXHAUSTED: rate limit exceeded' }), {
    status: 429,
    error: 'AI is busy, try again in a minute.',
    code: 'quota_busy',
  });

  // Timeout / Network drop
  assert.deepEqual(formatAiError(new Error('AbortError: The operation was aborted due to timeout')), {
    status: 504,
    error: 'AI provider timed out or could not be reached. Your entries were kept.',
    code: 'provider_timeout',
  });

  // Empty or invalid response
  assert.deepEqual(formatAiError(new Error('Empty response from provider')), {
    status: 502,
    error: 'AI returned an empty or incomplete result. Your entries were kept.',
    code: 'empty_result',
  });
});

test('AI Centralization: fillTemplate preserves 2 user fields, ignores unknown fields, and fills blanks cleanly', async () => {
  const config = { key: 'test-key', model: 'gemini-3.5-flash-lite' };
  const fields = [
    { key: 'clientName', label: 'Client Name', fieldType: 'text', allowAi: true, value: 'Acme Growth Corp' },
    { key: 'campaignGoal', label: 'Campaign Goal', fieldType: 'text', allowAi: true, value: 'Q3 Enterprise Lead Generation' },
    { key: 'deliverables', label: 'Deliverables summary', fieldType: 'textarea', allowAi: true, value: '' },
    { key: 'budgetTotal', label: 'Budget Total', fieldType: 'number', allowAi: false, value: '' },
  ];

  const mockFetcher = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    return Response.json({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              filledFields: [
                { key: 'clientName', value: 'Overwritten Name' },
                { key: 'campaignGoal', value: 'Overwritten Goal' },
                { key: 'deliverables', value: 'Produce thought leadership whitepapers and client case studies.' },
                { key: 'budgetTotal', value: '$75,000' },
                { key: 'unknownHallucinatedField', value: 'Should be ignored' },
              ],
              content: '# Project Plan\n\n**Client:** Acme Growth Corp\n**Goal:** Q3 Enterprise Lead Generation\n\nDeliverables:\nProduce thought leadership whitepapers and client case studies.',
            }),
          }],
        },
      }],
      usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45, totalTokenCount: 165 },
    });
  };

  const result = await fillTemplate(config, mockFetcher, {
    templateTitle: 'Campaign Strategy',
    templateKind: 'sop',
    templateContent: '# Project Plan\n\n**Client:** [Client Name]',
    requirements: 'Focus on enterprise B2B content marketing',
    fields,
  });

  // 2 typed user fields are strictly preserved verbatim
  assert.equal(result.filledFields.clientName, 'Acme Growth Corp');
  assert.equal(result.fieldSources.clientName, 'user');
  assert.equal(result.filledFields.campaignGoal, 'Q3 Enterprise Lead Generation');
  assert.equal(result.fieldSources.campaignGoal, 'user');

  // AI-eligible blank field is filled by AI
  assert.equal(result.filledFields.deliverables, 'Produce thought leadership whitepapers and client case studies.');
  assert.equal(result.fieldSources.deliverables, 'ai');

  // Unknown field is ignored
  assert.equal(Object.hasOwn(result.filledFields, 'unknownHallucinatedField'), false);

  // Blocked number field is kept blank
  assert.equal(result.filledFields.budgetTotal, '');
  assert.equal(result.fieldSources.budgetTotal, 'default');
});

test('AI Centralization: retries once on 429 or timeout then maps failure cleanly', async () => {
  const config = { key: 'test-key', model: 'gemini-3.5-flash-lite' };

  // Retries once on 429 and succeeds on 2nd attempt
  let calls = 0;
  const retrySuccessFetcher = async () => {
    calls += 1;
    if (calls === 1) {
      return new Response('Too Many Requests', { status: 429 });
    }
    return Response.json({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              markdown: '# Deployment SOP\n\n## Procedure\n1. Verify access.\n2. Deploy.',
            }),
          }],
        },
      }],
    });
  };

  const refined = await editDocument(config, retrySuccessFetcher, {
    content: '# Deployment SOP\n\n## Procedure\n1. Log in.\n2. Run script.',
    instruction: 'Make the steps shorter',
  });
  assert.equal(calls, 2);
  assert.match(refined, /Verify access/);

  // Exhausts retry on persistent 429 -> formatAiError maps to 429 busy
  let exhaustedCalls = 0;
  await assert.rejects(
    editDocument(config, async () => {
      exhaustedCalls += 1;
      return new Response('Rate limit', { status: 429 });
    }, {
      content: '# Doc\nBody',
      instruction: 'Shorten this',
    }),
    (err) => {
      assert.equal(exhaustedCalls, 2);
      const mapped = formatAiError(err);
      assert.equal(mapped.status, 429);
      assert.equal(mapped.code, 'quota_busy');
      return true;
    },
  );
});

test('AI Centralization: editDocument with "Add a security warning near the top" and "Make the steps shorter"', async () => {
  const config = { key: 'test-key', model: 'gemini-3.5-flash-lite' };
  const initialDoc = '# Deployment SOP\n\n## Procedure\n1. Log in to the production server.\n2. Run the deployment script with all required environment flags.';

  // Test 1: "Add a security warning near the top"
  const fetcher1 = async () => Response.json({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            markdown: '# Deployment SOP\n\n> **SECURITY WARNING:** Verify multi-factor authentication and rotate credentials before initiating deployment.\n\n## Procedure\n1. Log in to the production server.\n2. Run the deployment script with all required environment flags.',
          }),
        }],
      },
    }],
  });

  const refined1 = await editDocument(config, fetcher1, {
    content: initialDoc,
    instruction: 'Add a security warning near the top',
  });
  assert.match(refined1, /SECURITY WARNING/);
  // Verify the instruction itself wasn't pasted as a section
  assert.doesNotMatch(refined1, /^Add a security warning near the top$/m);

  // Test 2: "Make the steps shorter"
  const fetcher2 = async () => Response.json({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            markdown: '# Deployment SOP\n\n## Procedure\n1. Sign in.\n2. Run script.',
          }),
        }],
      },
    }],
  });

  const refined2 = await editDocument(config, fetcher2, {
    content: initialDoc,
    instruction: 'Make the steps shorter',
  });
  assert.match(refined2, /1\. Sign in\.\n2\. Run script\./);

  // Test 3: Rejects unchanged document
  await assert.rejects(
    editDocument(config, async () => Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ markdown: initialDoc }) }] } }],
    }), { content: initialDoc, instruction: 'Do nothing' }),
    /Invalid refined draft response/,
  );

  // Test 4: Rejects document if AI echoes instruction verbatim as a line
  await assert.rejects(
    editDocument(config, async () => Response.json({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              markdown: '# Deployment SOP\n\nAdd a security warning near the top\n\n## Procedure\n1. Log in.',
            }),
          }],
        },
      }],
    }), { content: initialDoc, instruction: 'Add a security warning near the top' }),
    /must not contain the edit instruction/,
  );
});

test('AI Centralization: writeReportSummary verified numbers stay exactly as calculated', async () => {
  const config = { key: 'test-key', model: 'gemini-3.5-flash-lite' };
  const report = {
    clientName: 'Acme Growth',
    period: { start: '2027-01-01', end: '2027-01-31' },
    comparison: { start: '2026-12-01', end: '2026-12-31' },
    source: 'google-analytics',
    comparisonSource: 'google-analytics',
    metrics: [
      { metric: 'Organic Sessions', unit: 'count', current: '12500', previous: '10000' },
      { metric: 'Conversion Rate', unit: '%', current: '3.2', previous: '4.0' },
    ],
  };

  const fetcher = async () => Response.json({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            observations: [
              { index: 0, action: 'check_source' },
              { index: 1, action: 'review_breakdown' },
            ],
          }),
        }],
      },
    }],
  });

  const markdownReport = await generateReportDraft(report, config, fetcher, 'Focus on organic conversions');
  // Numbers calculated by code in client-reports.mjs must appear verbatim in the rendered markdown
  assert.match(markdownReport, /12500/);
  assert.match(markdownReport, /10000/);
  assert.match(markdownReport, /2500/);
  assert.match(markdownReport, /25%/);
  assert.match(markdownReport, /3\.2/);
  assert.match(markdownReport, /4\.0/);
});

test('AI Centralization: Server endpoint guards, daily limit, timeout, empty response, and owner test', async () => {
  let activeScenario = 'ok';
  let dailyAttempts = 0;

  const mockConnection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, params) {
      if (sql.includes('SELECT (SELECT COUNT(*) FROM draft_usage')) {
        return [[{ count: 0 }]];
      }
      if (sql.includes('UPDATE gemini_daily_budget SET attempts=attempts+1')) {
        if (dailyAttempts >= params[0]) return [{ affectedRows: 0 }];
        dailyAttempts += 1;
        return [{ affectedRows: 1 }];
      }
      if (sql.includes('INSERT INTO draft_usage')) {
        return [{ affectedRows: 1 }];
      }
      return [{ affectedRows: 1 }];
    },
  };

  const mockDb = {
    async getConnection() {
      return mockConnection;
    },
    async execute(sql) {
      if (sql.includes('SELECT id, label')) return [[]];
      return [{ affectedRows: 1 }];
    },
  };

  const routes = {};
  mountDrafting({
    workspace: {
      get(path, handler) { routes[`GET ${path}`] = handler; },
      post(path, ...handlers) { routes[`POST ${path}`] = handlers[handlers.length - 1]; },
    },
    db: mockDb,
    ai: { key: 'test-key', model: 'gemini-3.5-flash-lite' },
    geminiDailyLimit: 2,
    requireWriteAccess: (_req, _res, next) => next?.(),
    getLimits: async () => ({ id: 'starter', operations: 10 }),
    fetcher: async () => {
      if (activeScenario === 'timeout') {
        throw new Error('Request timed out (AbortError)');
      }
      if (activeScenario === '404') {
        return new Response('Model not found', { status: 404 });
      }
      if (activeScenario === '429') {
        return new Response('Busy', { status: 429 });
      }
      if (activeScenario === 'empty') {
        return Response.json({ candidates: [] });
      }
      return Response.json({
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                status: 'ok',
                sections: [{ heading: 'Procedure', body: 'Verified step.' }],
                filledFields: [{ key: 'step', value: 'Filled value' }],
                content: '# Title\n\nFilled value',
              }),
            }],
          },
        }],
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
      });
    },
  });

  // 1. Settings "Test AI connection" - owner only
  let memberCode, memberBody;
  await routes['POST /drafting/test-connection'](
    { workspace: { id: 'w1', role: 'member' } },
    { status: (c) => { memberCode = c; return { json: (b) => { memberBody = b; } }; } },
  );
  assert.equal(memberCode, 403);
  assert.match(memberBody.error, /Only workspace owners/);

  // Owner success returns responseStatus: 'ok', latencyMs, message
  let ownerBody;
  await routes['POST /drafting/test-connection'](
    { workspace: { id: 'w1', role: 'owner' } },
    { json: (b) => { ownerBody = b; } },
  );
  assert.equal(ownerBody.ok, true);
  assert.equal(ownerBody.responseStatus, 'ok');
  assert.equal(ownerBody.status, 'ready');
  assert.equal(ownerBody.model, 'gemini-3.5-flash-lite');
  assert.ok(typeof ownerBody.latencyMs === 'number');
  assert.match(ownerBody.message, /gemini-3\.5-flash-lite/);

  // Owner test connection with wrong model (404)
  activeScenario = '404';
  let badModelCode, badModelBody;
  await routes['POST /drafting/test-connection'](
    { workspace: { id: 'w1', role: 'owner' } },
    { status: (c) => { badModelCode = c; return { json: (b) => { badModelBody = b; } }; } },
  );
  assert.equal(badModelCode, 502);
  assert.equal(badModelBody.code, 'invalid_model');

  // 2. User privacy guard: allowGemini: false returns 403 user_disabled on both endpoints
  activeScenario = 'ok';
  for (const [route, body] of [
    ['POST /drafting', { useAi: true, kind: 'sop', brief: 'Test brief' }],
    ['POST /drafting/fill-template', {
      templateTitle: 'T',
      templateKind: 'sop',
      templateContent: '# T',
      fields: [{ key: 'step', label: 'Step' }],
    }],
  ]) {
    let disabledCode, disabledBody;
    await routes[route](
      {
        workspace: { id: 'w1', role: 'member', memory: '' },
        account: { id: 'a1', allowGemini: false },
        body,
      },
      { status: (c) => { disabledCode = c; return { json: (b) => { disabledBody = b; } }; } },
    );
    assert.equal(disabledCode, 403);
    assert.equal(disabledBody.code, 'user_disabled');
  }

  // 3. Forced timeout via /drafting/fill-template returns 504 and preserves user input
  activeScenario = 'timeout';
  let timeoutCode, timeoutBody;
  await routes['POST /drafting/fill-template'](
    {
      workspace: { id: 'w1', role: 'owner', memory: '' },
      account: { id: 'a1', allowGemini: true },
      body: {
        templateTitle: 'SOP',
        templateKind: 'sop',
        templateContent: '# SOP',
        fields: [{ key: 'step', label: 'Step', value: '' }],
      },
    },
    { status: (c) => { timeoutCode = c; return { json: (b) => { timeoutBody = b; } }; } },
  );
  assert.equal(timeoutCode, 504);
  assert.equal(timeoutBody.code, 'provider_timeout');
  assert.match(timeoutBody.error, /Your entries were kept/);

  // 4. Empty response via /drafting returns 502 empty_result
  activeScenario = 'empty';
  let emptyCode, emptyBody;
  await routes['POST /drafting'](
    {
      workspace: { id: 'w1', role: 'owner', memory: '' },
      account: { id: 'a1', allowGemini: true },
      body: { useAi: true, kind: 'sop', brief: 'Test brief' },
    },
    { locals: {}, status: (c) => { emptyCode = c; return { json: (b) => { emptyBody = b; } }; } },
  );
  assert.equal(emptyCode, 502);
  assert.equal(emptyBody.code, 'empty_result');

  // 5. Business Memory preview mismatch returns 409
  activeScenario = 'ok';
  let mismatchCode, mismatchBody;
  await routes['POST /drafting/fill-template'](
    {
      workspace: { id: 'w1', role: 'owner', memory: 'Current guidance' },
      account: { id: 'a1', allowGemini: true },
      body: {
        useMemory: true,
        guidancePreview: 'Stale guidance',
        templateTitle: 'SOP',
        templateKind: 'sop',
        templateContent: '# SOP',
        fields: [{ key: 'step', label: 'Step', value: '' }],
      },
    },
    { status: (c) => { mismatchCode = c; return { json: (b) => { mismatchBody = b; } }; } },
  );
  assert.equal(mismatchCode, 409);
  assert.match(mismatchBody.error, /Business Memory changed/);

  // A real preview database must record the reservation before the provider succeeds.
  const previewRoutes = {};
  mountDrafting({
    workspace: {
      get() {},
      post(path, ...handlers) { previewRoutes[path] = handlers.at(-1); },
    },
    db: createMockDb(),
    ai: { key: 'test-key', model: 'gemini-3.5-flash-lite' },
    geminiDailyLimit: 10,
    requireWriteAccess: (_req, _res, next) => next?.(),
    getLimits: async () => ({ id: 'starter', operations: 1 }),
    fetcher: async () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
      filledFields: [{ key: 'step', value: 'Check equipment.' }],
      content: '# Handover',
    }) }] } }] }),
  });
  const request = {
    workspace: { id: 'test-workspace', role: 'owner', memory: '' },
    account: { id: 'test-account', allowGemini: true },
    body: {
      templateTitle: 'Handover',
      templateKind: 'sop',
      templateContent: '# Handover',
      fields: [{ key: 'step', label: 'Procedure', allowAi: true }],
    },
  };
  const runPreviewFill = async () => {
    const result = { status: 200 };
    const response = {
      status(code) { result.status = code; return this; },
      json(body) { result.body = body; },
    };
    await previewRoutes['/drafting/fill-template'](request, response);
    return result;
  };
  const preview = await runPreviewFill();
  assert.equal(preview.status, 200);
  assert.equal(preview.body.filledFields.step, 'Check equipment.');
  assert.equal((await runPreviewFill()).status, 429);

  // 6. Daily limit reached returns 429
  dailyAttempts = 2; // Equals geminiDailyLimit = 2
  let limitCode, limitBody;
  await routes['POST /drafting'](
    {
      workspace: { id: 'w1', role: 'owner', memory: '' },
      account: { id: 'a1', allowGemini: true },
      body: { useAi: true, kind: 'sop', brief: 'Test brief' },
    },
    { locals: {}, status: (c) => { limitCode = c; return { json: (b) => { limitBody = b; } }; } },
  );
  assert.equal(limitCode, 429);
  assert.match(limitBody.error, /Daily AI limit reached/);
});

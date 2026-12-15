import { GoogleGenAI, Type } from '@google/genai';
import { AI_PROMPTS } from './aiPrompts.js';
import { compareReport, reportActions } from './client-reports.mjs';

const REQUEST_TIMEOUT_MS = 25000;
const MAX_DOCUMENT_LENGTH = 16000;
const MAX_MEMORY_LENGTH = 10500;
const MAX_BRIEF_LENGTH = 4000;
const MAX_INSTRUCTION_LENGTH = 500;
const MAX_REQUIREMENTS_LENGTH = 2000;

function createGeminiClient(apiKey) {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: REQUEST_TIMEOUT_MS,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function readAiConfig(env = process.env, overrideAi = undefined) {
  const key = (overrideAi !== undefined && overrideAi !== null)
    ? (typeof overrideAi.key === 'string' ? overrideAi.key.trim() : '')
    : (typeof env?.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : '');
  const model = (overrideAi !== undefined && overrideAi !== null)
    ? (typeof overrideAi.model === 'string' ? overrideAi.model.trim() : '')
    : (typeof env?.GEMINI_MODEL === 'string' ? env.GEMINI_MODEL.trim() : '');
  const isConfigured = Boolean(key && model);
  return {
    key,
    model,
    isConfigured,
    status: !key ? 'no_server_key' : (!model ? 'missing_model' : 'ready'),
  };
}

export function formatAiError(err) {
  const status = err?.status;
  const msg = String(err?.message ?? '');
  if (/API key is not configured/i.test(msg)) {
    return { status: 503, error: "AI isn't set up on this server (GEMINI_API_KEY is not configured).", code: 'no_server_key' };
  }
  if (/model is not configured/i.test(msg)) {
    return { status: 503, error: "AI isn't set up on this server (GEMINI_MODEL is not configured).", code: 'missing_model' };
  }
  if (status === 400 && /input|length|characters|fields|instruction/i.test(msg)) {
    return { status: 400, error: msg, code: 'invalid_input' };
  }
  if (status === 401 || /UNAUTHENTICATED|auth.*expired|invalid authentication/i.test(msg)) {
    return { status: 502, error: 'AI authentication expired or failed. Check server configuration.', code: 'auth_expired' };
  }
  if (status === 403 || /PERMISSION_DENIED|API_KEY_INVALID|API key not valid/i.test(msg) || (status === 400 && /api[_ ]?key/i.test(msg))) {
    return { status: 502, error: 'AI key is unauthorized or invalid. Check server configuration.', code: 'invalid_key' };
  }
  if (status === 404 || /NOT_FOUND|model.*not found/i.test(msg) || (status === 400 && /\bmodel\b/i.test(msg))) {
    return { status: 502, error: 'Configured AI model was not found or is unsupported by the provider.', code: 'invalid_model' };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(msg)) {
    return { status: 429, error: 'AI is busy, try again in a minute.', code: 'quota_busy' };
  }
  if (/timeout|timed out|AbortError|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|fetch failed/i.test(msg)) {
    return { status: 504, error: 'AI provider timed out or could not be reached. Your entries were kept.', code: 'provider_timeout' };
  }
  if (/Empty response|Invalid refined draft response|Invalid draft response|Invalid filled template response|Invalid report observations/i.test(msg)) {
    return { status: 502, error: 'AI returned an empty or incomplete result. Your entries were kept.', code: 'empty_result' };
  }
  return { status: 502, error: 'AI could not produce a valid draft. Your entries were kept.', code: 'provider_error' };
}

function logAiAudit({ feature, workspaceId = 'direct', status, durationMs, usage }) {
  const promptTokens = usage?.promptTokens ?? 0;
  const candidatesTokens = usage?.candidatesTokens ?? 0;
  const totalTokens = usage?.totalTokens ?? 0;
  console.log(
    '[AI Audit] feature=%s workspace=%s status=%s durationMs=%d promptTokens=%d candidatesTokens=%d totalTokens=%d',
    feature,
    workspaceId,
    status,
    durationMs,
    promptTokens,
    candidatesTokens,
    totalTokens,
  );
}

async function executeStructuredModel(config, fetcher, { instruction, input, schema, maxOutputTokens }) {
  if (!config?.key) throw new Error('Gemini API key is not configured.');
  if (!config?.model) throw new Error('Gemini model is not configured.');

  if (fetcher && fetcher !== fetch) {
    const reply = await fetcher(
      'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(config.model) + ':generateContent',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.key },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instruction }] },
          contents: [{ parts: [{ text: JSON.stringify(input) }] }],
          generationConfig: { responseMimeType: 'application/json', responseSchema: schema, maxOutputTokens },
        }),
      },
    );
    if (!reply.ok) {
      const err = new Error('Draft provider request failed');
      err.status = reply.status;
      throw err;
    }
    const answer = await reply.json();
    const text = answer.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
    if (!text.trim()) throw new Error('Empty response from provider');
    const meta = answer.usageMetadata;
    return {
      data: JSON.parse(text),
      usage: {
        promptTokens: meta?.promptTokenCount ?? 0,
        candidatesTokens: meta?.candidatesTokenCount ?? 0,
        totalTokens: meta?.totalTokenCount ?? 0,
      },
    };
  }

  const client = createGeminiClient(config.key);
  const response = await client.models.generateContent({
    model: config.model,
    contents: JSON.stringify(input),
    config: {
      systemInstruction: instruction,
      responseMimeType: 'application/json',
      responseSchema: schema,
      maxOutputTokens: Math.max(maxOutputTokens ?? 2048, 2048),
    },
  });
  const text = (response.text ?? '').trim();
  if (!text) throw new Error('Empty response from Gemini');
  const meta = response.usageMetadata;
  return {
    data: JSON.parse(text),
    usage: {
      promptTokens: meta?.promptTokenCount ?? 0,
      candidatesTokens: meta?.candidatesTokenCount ?? 0,
      totalTokens: meta?.totalTokenCount ?? 0,
    },
  };
}

async function requestStructuredModel(config, fetcher, params, audit = {}) {
  const start = Date.now();
  const feature = audit.feature ?? 'unknown';
  const workspaceId = audit.workspaceId ?? 'direct';
  try {
    let result;
    try {
      result = await executeStructuredModel(config, fetcher, params);
    } catch (err) {
      const msg = String(err?.message ?? '');
      const isTemp =
        err?.status === 429 ||
        err?.status === 503 ||
        /timeout|timed out|AbortError|ETIMEDOUT|ECONNRESET|ECONNREFUSED|fetch failed/i.test(msg);
      if (isTemp) {
        // Retry once on temporary network or busy errors
        await new Promise((resolve) => setTimeout(resolve, 250));
        result = await executeStructuredModel(config, fetcher, params);
      } else {
        throw err;
      }
    }
    logAiAudit({
      feature,
      workspaceId,
      status: 'ok',
      durationMs: Date.now() - start,
      usage: result.usage,
    });
    return result.data;
  } catch (err) {
    const formatted = formatAiError(err);
    logAiAudit({
      feature,
      workspaceId,
      status: formatted.code,
      durationMs: Date.now() - start,
    });
    throw err;
  }
}

export async function testConnection(config, fetcher = fetch, audit = {}) {
  if (!config?.key) throw new Error('Gemini API key is not configured.');
  if (!config?.model) throw new Error('Gemini model is not configured.');
  const data = await requestStructuredModel(config, fetcher, {
    instruction: AI_PROMPTS.testConnection,
    input: { ping: true },
    schema: {
      type: Type.OBJECT,
      required: ['status'],
      properties: { status: { type: Type.STRING } },
    },
    maxOutputTokens: 64,
  }, { feature: 'test-connection', workspaceId: audit.workspaceId });
  return data?.status === 'ok' || Boolean(data);
}

function isIdentityField(label = '') {
  return /\b(name|owner|manager|lead|approver|prepared by|contact|client accounts|author|reviewer)\b/i.test(label);
}

function containsInventedNumbersOrDates(text, allowedSources) {
  const combinedSources = allowedSources.join(' ').toLowerCase();

  const numberMatches = text.match(/\b\d+(?:\.\d+)?%?|\$\d+/g);
  if (numberMatches) {
    for (const match of numberMatches) {
      if (!combinedSources.includes(match.toLowerCase())) {
        return true;
      }
    }
  }

  const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  for (const month of months) {
    const monthRegex = new RegExp(`\\b${month}\\b`, 'i');
    if (monthRegex.test(text) && !monthRegex.test(combinedSources)) {
      return true;
    }
  }

  return false;
}

function inputError(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

export async function fillTemplate(config, fetcher, { templateTitle, templateKind, templateContent, requirements = '', fields, memory = '', workspaceId }) {
  if (typeof templateTitle !== 'string' || !templateTitle.trim() || templateTitle.length > 160) {
    throw inputError('Template title must be between 1 and 160 characters.');
  }
  if (typeof templateContent !== 'string' || !templateContent.trim() || templateContent.length > MAX_DOCUMENT_LENGTH) {
    throw inputError('Template content must be within 16,000 characters.');
  }
  if (typeof requirements !== 'string' || requirements.length > MAX_REQUIREMENTS_LENGTH) {
    throw inputError('Requirements must be up to 2,000 characters.');
  }
  if (typeof memory !== 'string' || memory.length > MAX_MEMORY_LENGTH) {
    throw inputError('Selected Business Memory exceeds length limit.');
  }
  if (!Array.isArray(fields) || fields.length < 1 || fields.length > 25) {
    throw inputError('Template fields must contain between 1 and 25 entries.');
  }

  const userValues = new Map(
    fields
      .filter((field) => typeof field.value === 'string' && field.value.trim().length > 0)
      .map((field) => [field.key, field.value.trim()]),
  );

  const data = await requestStructuredModel(config, fetcher, {
    instruction: AI_PROMPTS.fillTemplate,
    input: {
      templateTitle,
      templateKind,
      requirements: requirements.trim(),
      ...(memory ? { memory } : {}),
      fields: fields.map(({ key, label, hint, value, allowAi, fieldType }) => ({
        allowAi,
        fieldType,
        key,
        label,
        ...(hint ? { hint } : {}),
        value: typeof value === 'string' ? value.trim() : '',
      })),
      templateContent,
    },
    schema: {
      type: Type.OBJECT,
      required: ['filledFields', 'content'],
      properties: {
        filledFields: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['key', 'value'],
            properties: {
              key: { type: Type.STRING },
              value: { type: Type.STRING },
            },
          },
        },
        content: { type: Type.STRING },
      },
    },
    maxOutputTokens: 4096,
  }, { feature: 'fill-template', workspaceId });

  if (!Array.isArray(data?.filledFields) || typeof data?.content !== 'string' || !data.content.trim() || data.content.length > MAX_DOCUMENT_LENGTH) {
    throw new Error('Invalid filled template response');
  }

  const validKeys = new Set(fields.map((field) => field.key));
  const aiMap = new Map();
  for (const item of data.filledFields) {
    if (item && typeof item.key === 'string' && validKeys.has(item.key) && typeof item.value === 'string' && item.value.trim()) {
      aiMap.set(item.key, item.value.trim().slice(0, 700));
    }
  }

  const resolvedFields = {};
  const fieldSources = {};
  const allowedSources = [requirements, memory, ...userValues.values()];
  const combinedSources = allowedSources.join(' ').toLowerCase();

  for (const field of fields) {
    if (userValues.has(field.key)) {
      resolvedFields[field.key] = userValues.get(field.key);
      fieldSources[field.key] = 'user';
    } else if (field.allowAi === false || field.fieldType === 'number' || field.fieldType === 'date') {
      resolvedFields[field.key] = '';
      fieldSources[field.key] = 'default';
    } else if (aiMap.has(field.key)) {
      const candidate = aiMap.get(field.key);
      if (isIdentityField(field.label) && !combinedSources.includes(candidate.toLowerCase())) {
        resolvedFields[field.key] = '';
        fieldSources[field.key] = 'default';
      } else if (containsInventedNumbersOrDates(candidate, allowedSources)) {
        resolvedFields[field.key] = '';
        fieldSources[field.key] = 'default';
      } else {
        resolvedFields[field.key] = candidate;
        fieldSources[field.key] = 'ai';
      }
    } else {
      resolvedFields[field.key] = '';
      fieldSources[field.key] = 'default';
    }
  }

  return {
    filledFields: resolvedFields,
    fieldSources,
    content: data.content.trim(),
  };
}

export async function editDocument(config, fetcher, { content, instruction, memory = '', workspaceId }) {
  if (typeof instruction !== 'string' || !instruction.trim() || instruction.length > MAX_INSTRUCTION_LENGTH) {
    throw inputError('Enter an edit instruction up to 500 characters.');
  }
  if (typeof content !== 'string' || !content.trim() || content.length > MAX_DOCUMENT_LENGTH) {
    throw inputError('Document content must not be empty and under 16,000 characters.');
  }
  if (typeof memory !== 'string' || memory.length > MAX_MEMORY_LENGTH) {
    throw inputError('Selected Business Memory exceeds length limit.');
  }

  const data = await requestStructuredModel(config, fetcher, {
    instruction: AI_PROMPTS.editDocument,
    input: { instruction: instruction.trim(), content: content.trim(), ...(memory ? { memory: memory.trim() } : {}) },
    schema: {
      type: Type.OBJECT,
      required: ['markdown'],
      properties: {
        markdown: { type: Type.STRING },
      },
    },
    maxOutputTokens: 4096,
  }, { feature: 'edit-document', workspaceId });

  const next = typeof data?.markdown === 'string' ? data.markdown.trim() : '';
  if (!next || next.length > MAX_DOCUMENT_LENGTH || next === content.trim()) {
    throw new Error('Invalid refined draft response');
  }

  const trimmedInstruction = instruction.trim().toLowerCase();
  if (trimmedInstruction.length > 10) {
    const lines = next.split('\n').map((l) => l.trim().toLowerCase());
    if (lines.includes(trimmedInstruction)) {
      throw new Error('Refined document must not contain the edit instruction.');
    }
  }

  return next;
}

export async function composeSteps(config, fetcher, { kind, brief, memory = '', headings, workspaceId }) {
  if (typeof brief !== 'string' || brief.length > MAX_BRIEF_LENGTH) {
    throw inputError('Brief must be up to 4,000 characters.');
  }
  if (typeof memory !== 'string' || memory.length > MAX_MEMORY_LENGTH) {
    throw inputError('Selected Business Memory exceeds length limit.');
  }

  const data = await requestStructuredModel(config, fetcher, {
    instruction: AI_PROMPTS.composeSteps,
    input: { kind, brief, memory, ...(headings ? { headings } : {}) },
    schema: {
      type: Type.OBJECT,
      required: ['sections'],
      properties: {
        sections: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['heading', 'body'],
            properties: {
              heading: { type: Type.STRING },
              body: { type: Type.STRING },
            },
          },
        },
      },
    },
    maxOutputTokens: 4096,
  }, { feature: 'compose-steps', workspaceId });

  const sections = data?.sections;
  if (!Array.isArray(sections) || sections.length < 1 || sections.length > 12 ||
      sections.some(({ heading, body }) => typeof heading !== 'string' || typeof body !== 'string' ||
        !heading.trim() || !body.trim() || heading.length > 120)) {
    throw new Error('Invalid draft response');
  }
  if (headings && (sections.length !== headings.length ||
      sections.some(({ heading }, index) => heading !== headings[index]))) {
    throw new Error('Unexpected guide headings');
  }
  const result = sections.map(({ heading, body }) => heading + '\n' + body).join('\n\n');
  if (result.length > MAX_DOCUMENT_LENGTH) throw new Error('Draft exceeds editor length');
  return result;
}

export async function writeReportSummary(config, fetcher, { report, memory = '', workspaceId }) {
  if (!report || !Array.isArray(report.metrics) || report.metrics.length < 1 || report.metrics.length > 30) {
    throw inputError('Report metrics must contain between 1 and 30 rows.');
  }
  if (typeof memory !== 'string' || memory.length > MAX_MEMORY_LENGTH) {
    throw inputError('Selected Business Memory exceeds length limit.');
  }

  const metrics = compareReport(report.metrics).map(({ metric, direction, changePercent }) => ({ metric, direction, changePercent }));
  const data = await requestStructuredModel(config, fetcher, {
    instruction: AI_PROMPTS.writeReportSummary,
    input: { metrics, ...(memory && { memory }) },
    schema: {
      type: Type.OBJECT,
      required: ['observations'],
      properties: {
        observations: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['index', 'action'],
            properties: {
              index: { type: Type.INTEGER },
              action: { type: Type.STRING },
            },
          },
        },
      },
    },
    maxOutputTokens: 1024,
  }, { feature: 'write-report-summary', workspaceId });

  const observations = data?.observations ?? [];
  if (
    !Array.isArray(observations) ||
    observations.length < 1 ||
    observations.length > 5 ||
    observations.some(
      (item) =>
        !item ||
        !Number.isInteger(item.index) ||
        !metrics[item.index] ||
        typeof item.action !== 'string' ||
        !Object.hasOwn(reportActions, item.action),
    ) ||
    new Set(observations.map(({ index }) => index)).size !== observations.length
  ) {
    throw new Error('Invalid report observations');
  }
  return observations;
}

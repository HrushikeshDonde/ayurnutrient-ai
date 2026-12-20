import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-carbon';
const DECISION_MODEL_NAME = 'gemini-decision-1';
const LIVE_MODEL_NAME = 'gemini-live-1';
const MAX_OUTPUT_TOKENS = 32768;

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const ALLOWED_DIETS = new Set([
  'Vegetarian',
  'Vegan',
  'Eggetarian',
  'Non-Vegetarian',
]);

const ALLOWED_GOALS = new Set([
  'Balanced Nutrition',
  'Weight Management',
  'Energy Improvement',
]);

const ALLOWED_DOSHAS = new Set(['None', 'Vata', 'Pitta', 'Kapha']);
const ALLOWED_LANGUAGES = new Set(['English', 'Hindi', 'Marathi']);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please add it in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getDecisionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please add it in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

let cachedLiveClient: GoogleGenAI | null = null;
let cachedLiveKey = '';

function getLiveClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please add it in Settings > Secrets.'
    );
  }
  if (!cachedLiveClient || cachedLiveKey !== apiKey) {
    cachedLiveClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        apiVersion: 'v1beta',
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
    cachedLiveKey = apiKey;
  }
  return cachedLiveClient;
}

function getFriendlyApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|invalid api key|PERMISSION_DENIED|\b403\b/i.test(raw)) {
    return {
      status: 403,
      message:
        'Gemini API access was rejected. Please verify your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|\b429\b/i.test(raw)) {
    return {
      status: 429,
      message:
        'Rate limit or quota reached for the Gemini API. Please wait briefly or check your key quota in Settings > Secrets.',
    };
  }
  if (/NOT_FOUND|\b404\b/i.test(raw)) {
    return {
      status: 404,
      message: `Model '${MODEL_NAME}' was not found for this API configuration. Please verify model availability.`,
    };
  }
  if (/GEMINI_API_KEY is not configured/i.test(raw)) {
    return { status: 500, message: raw };
  }
  return {
    status: 502,
    message: raw || 'Upstream Gemini API request failed. Please try again.',
  };
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        /\b(500|502|503|504)\b|UNAVAILABLE|DEADLINE_EXCEEDED|fetch failed/i.test(
          msg
        );
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 650 * (attempt + 1)));
    }
  }
  throw lastError;
}

function parseJsonSafely<T>(rawText: string | undefined): T {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) {
    throw new Error('Model returned an empty JSON response.');
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const fenced = trimmed.match(/```json\s*([\s\S]*?)\s*```/i);
    if (fenced?.[1]) {
      return JSON.parse(fenced[1].trim()) as T;
    }
    const braced = trimmed.match(/(\{[\s\S]*\})/);
    if (braced?.[1]) {
      return JSON.parse(braced[1].trim()) as T;
    }
    throw new Error('Model response could not be parsed as valid JSON.');
  }
}

const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    report_date: {
      type: 'string',
      description:
        'ISO date YYYY-MM-DD if clearly visible, otherwise the printed date string or "Unknown".',
    },
    lab_name: {
      type: 'string',
      description: 'Laboratory or diagnostic center name printed on the report.',
    },
    patient_label: {
      type: 'string',
      description: 'Patient name or synthetic identifier if visible, else empty string.',
    },
    notes: {
      type: 'string',
      description:
        'Brief factual note about image legibility, smudges, or blurred fields.',
    },
    measurements: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          test_name: {
            type: 'string',
            description: 'Standardized clinical test name exactly as shown or lightly cleaned (e.g., "Vitamin D (25-OH)", "HbA1c", "Hemoglobin", "Serum Ferritin").',
          },
          value: {
            type: 'string',
            description:
              'Exact numeric/text value read from the report. If blurred, obscured, smudged, cut off, or unreadable, MUST be "Unreadable" — NEVER guess or invent a number.',
          },
          unit: {
            type: 'string',
            description: 'Exact unit printed beside the value (e.g., ng/mL, %, g/dL, mg/dL, mmol/L, pg/mL). Empty string if illegible.',
          },
          reference_range: {
            type: 'string',
            description: 'Printed biological reference range on the report, or empty string if absent/illegible.',
          },
          status: {
            type: 'string',
            enum: ['Low', 'Normal', 'High', 'Uncertain'],
            description:
              'Set to "Uncertain" whenever is_uncertain is true or value cannot be reliably compared to reference range.',
          },
          is_uncertain: {
            type: 'boolean',
            description:
              'true if the value is blurred, smudged, obscured, faded, glared, ambiguous, or missing; false only when the printed digits are clearly legible.',
          },
          uncertainty_reason: {
            type: 'string',
            description:
              'If is_uncertain is true, briefly explain why (e.g., "Value obscured by blur/smudge"). Otherwise empty string.',
          },
        },
        required: [
          'test_name',
          'value',
          'unit',
          'reference_range',
          'status',
          'is_uncertain',
          'uncertainty_reason',
        ],
      },
    },
  },
  required: ['report_date', 'lab_name', 'measurements', 'notes'],
};

const INSIGHTS_CARD_SCHEMA = (description: string) => ({
  type: 'object',
  properties: {
    title: { type: 'string' },
    bullets: {
      type: 'array',
      items: { type: 'string' },
      description,
    },
  },
  required: ['title', 'bullets'],
});

const INSIGHTS_SCHEMA = {
  type: 'object',
  properties: {
    language: {
      type: 'string',
      enum: ['English', 'Hindi', 'Marathi'],
    },
    summary_headline: {
      type: 'string',
      description: 'One short, plain-language sentence (max 15 words) summarizing the main takeaway.',
    },
    confirmed_observations: INSIGHTS_CARD_SCHEMA(
      '3 to 4 short factual bullet strings. Each bullet MUST be ONE simple sentence (max 12–15 words) formatted as "Short Lead-in: plain takeaway."'
    ),
    nutrition_considerations: INSIGHTS_CARD_SCHEMA(
      '3 to 4 short Indian-diet nutrition/lifestyle bullet strings (reflecting dietary preference and optional dosha). Each MUST be ONE simple sentence (max 12–15 words) formatted as "Short Lead-in: plain takeaway."'
    ),
    missing_uncertain: INSIGHTS_CARD_SCHEMA(
      'Up to 3 to 4 short bullet strings flagging blurred/unreadable values or unit mismatches. Each MUST be ONE simple sentence (max 12–15 words) formatted as "Short Lead-in: plain takeaway."'
    ),
    dietitian_questions: INSIGHTS_CARD_SCHEMA(
      '3 to 4 short practical consultation questions. Each MUST be ONE simple sentence (max 12–15 words) formatted as "Short Lead-in: plain question?"'
    ),
  },
  required: [
    'language',
    'summary_headline',
    'confirmed_observations',
    'nutrition_considerations',
    'missing_uncertain',
    'dietitian_questions',
  ],
};

function sanitizeProfile(input: unknown) {
  const obj = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  const diet = typeof obj.dietaryPreference === 'string' && ALLOWED_DIETS.has(obj.dietaryPreference)
    ? obj.dietaryPreference
    : 'Vegetarian';
  const goal = typeof obj.nutritionGoal === 'string' && ALLOWED_GOALS.has(obj.nutritionGoal)
    ? obj.nutritionGoal
    : 'Balanced Nutrition';
  const dosha = typeof obj.dosha === 'string' && ALLOWED_DOSHAS.has(obj.dosha)
    ? obj.dosha
    : 'None';
  const language = typeof obj.language === 'string' && ALLOWED_LANGUAGES.has(obj.language)
    ? obj.language
    : 'English';
  return { dietaryPreference: diet, nutritionGoal: goal, dosha, language };
}

interface IncomingReport {
  id?: unknown;
  fileName?: unknown;
  mimeType?: unknown;
  base64Data?: unknown;
}

const app = express();
app.use(express.json({ limit: '28mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    model: MODEL_NAME,
    decisionModel: DECISION_MODEL_NAME,
    liveModel: LIVE_MODEL_NAME,
  });
});

// 1. Live Multimodal Extraction Endpoint
app.post('/api/extract', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const body = req.body as { reports?: IncomingReport[] };
    if (!Array.isArray(body?.reports) || body.reports.length === 0) {
      res.status(400).json({ error: 'Please upload at least one lab report file.' });
      return;
    }
    if (body.reports.length > 6) {
      res.status(400).json({ error: 'You can analyze up to 6 reports at a time.' });
      return;
    }

    const validatedReports = body.reports.map((r, index) => {
      const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim().slice(0, 80) : `report-${index + 1}`;
      const fileName =
        typeof r.fileName === 'string' && r.fileName.trim()
          ? r.fileName.trim().slice(0, 140)
          : `Report_${index + 1}`;
      const mimeType = typeof r.mimeType === 'string' ? r.mimeType.trim().toLowerCase() : '';
      const rawBase64 = typeof r.base64Data === 'string' ? r.base64Data.trim() : '';
      const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;

      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        throw new Error(`Unsupported file type "${mimeType}" for "${fileName}". Use PDF, PNG, JPG, or WEBP.`);
      }
      if (!cleanBase64 || cleanBase64.length < 32) {
        throw new Error(`Empty or invalid file payload for "${fileName}".`);
      }
      if (cleanBase64.length > 10 * 1024 * 1024) {
        throw new Error(`File "${fileName}" exceeds the 7 MB size limit.`);
      }

      return { id, fileName, mimeType, cleanBase64 };
    });

    const ai = getGeminiClient();

    const perReportResults = await Promise.all(
      validatedReports.map(async (report) => {
        const callStart = Date.now();
        const isPdf = report.mimeType === 'application/pdf';
        const mediaBlock = isPdf
          ? {
              type: 'document' as const,
              mime_type: 'application/pdf' as const,
              data: report.cleanBase64,
            }
          : {
              type: 'image' as const,
              mime_type: report.mimeType as 'image/png' | 'image/jpeg' | 'image/webp',
              data: report.cleanBase64,
            };

        const extractionPrompt = [
          `Extract all laboratory biomarker measurements from this medical lab report ("${report.fileName}").`,
          'Rules (strict):',
          '1. Convert report_date to ISO YYYY-MM-DD when clearly readable.',
          '2. Preserve exact printed units (e.g., ng/mL, %, g/dL, mg/dL, mmol/L, pg/mL). Do NOT convert units.',
          '3. NEVER guess, estimate, or hallucinate missing, blurry, smudged, glared, cut-off, or obscured values.',
          '4. If any measurement value is blurry, obscured, faded, or unreadable, set value to "Unreadable", status to "Uncertain", is_uncertain to true, and clearly explain why in uncertainty_reason.',
          '5. Compare each legible value carefully against its printed reference range on the report to assign status: Low, Normal, or High. If no reference range exists or it is unclear, set status to "Uncertain" and explain.',
          '6. Keep test_name clean and standard (e.g., "Vitamin D (25-OH)", "HbA1c", "Hemoglobin", "Serum Ferritin", "Fasting Blood Glucose", "Vitamin B12", "Total Cholesterol", "Serum Calcium").',
        ].join('\n');

        const interaction = await withRetry(() =>
          ai.interactions.create({
            model: MODEL_NAME,
            system_instruction:
              'You are a precision clinical lab report OCR and structured extraction engine. Accuracy and refusal to fabricate unreadable data are your highest priorities. Never invent numbers.',
            input: [mediaBlock, { type: 'text', text: extractionPrompt }],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: EXTRACTION_SCHEMA,
            },
            generation_config: {
              thinking_level: 'low',
              max_output_tokens: MAX_OUTPUT_TOKENS,
            },
            store: false,
          })
        );

        const parsed = parseJsonSafely<{
          report_date: string;
          lab_name: string;
          patient_label?: string;
          notes?: string;
          measurements: Array<{
            test_name: string;
            value: string;
            unit: string;
            reference_range: string;
            status: 'Low' | 'Normal' | 'High' | 'Uncertain';
            is_uncertain: boolean;
            uncertainty_reason?: string;
          }>;
        }>(interaction.output_text);

        const safeMeasurements = Array.isArray(parsed.measurements)
          ? parsed.measurements.map((m) => {
              const rawVal = String(m.value ?? '').trim();
              const looksUnreadable =
                !rawVal ||
                /unreadable|unclear|blur|obscured|illegible|n\/a|unknown|\?\?/i.test(rawVal);
              const isUncertain = Boolean(m.is_uncertain) || looksUnreadable;
              return {
                test_name: String(m.test_name ?? 'Unnamed Test').trim(),
                value: isUncertain && looksUnreadable ? 'Unreadable' : rawVal,
                unit: String(m.unit ?? '').trim(),
                reference_range: String(m.reference_range ?? '').trim(),
                status: isUncertain
                  ? 'Uncertain'
                  : (['Low', 'Normal', 'High', 'Uncertain'].includes(m.status)
                      ? m.status
                      : 'Uncertain'),
                is_uncertain: isUncertain,
                uncertainty_reason: isUncertain
                  ? String(m.uncertainty_reason || 'Value appears blurred, obscured, or ambiguous on the report.').trim()
                  : '',
              };
            })
          : [];

        return {
          report: {
            report_id: report.id,
            file_name: report.fileName,
            report_date: String(parsed.report_date || 'Unknown').trim(),
            lab_name: String(parsed.lab_name || 'Unknown Laboratory').trim(),
            patient_label: String(parsed.patient_label || '').trim(),
            notes: String(parsed.notes || '').trim(),
            measurements: safeMeasurements,
          },
          meta: {
            fileName: report.fileName,
            interactionId: interaction.id,
            durationMs: Date.now() - callStart,
            rawExtracted: parsed,
          },
        };
      })
    );

    const extractedReports = perReportResults.map((item) => item.report);
    const totalDurationMs = Date.now() - startedAt;

    res.json({
      reports: extractedReports,
      trace: {
        endpoint: '/api/extract',
        label: `Extracted ${extractedReports.length} lab report${extractedReports.length > 1 ? 's' : ''}`,
        model: MODEL_NAME,
        status: 'success',
        httpStatus: 200,
        durationMs: totalDurationMs,
        interactionId: perReportResults.map((r) => r.meta.interactionId).filter(Boolean).join(', '),
        payloadSummary: `${extractedReports.length} file(s) → ${extractedReports.reduce((acc, r) => acc + r.measurements.length, 0)} biomarkers extracted`,
        rawJson: {
          model: MODEL_NAME,
          reports: perReportResults.map((r) => ({
            fileName: r.meta.fileName,
            interactionId: r.meta.interactionId,
            durationMs: r.meta.durationMs,
            extracted: r.meta.rawExtracted,
          })),
        },
      },
    });
  } catch (err) {
    const { status, message } = getFriendlyApiError(err);
    const durationMs = Date.now() - startedAt;
    res.status(status).json({
      error: message,
      trace: {
        endpoint: '/api/extract',
        label: 'Lab report extraction failed',
        model: MODEL_NAME,
        status: 'error',
        httpStatus: status,
        durationMs,
        errorMessage: message,
        rawJson: { error: message },
      },
    });
  }
});

// 2. Context-Aware Multilingual Nutrition Insights Endpoint
app.post('/api/insights', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const body = req.body as {
      timeline?: unknown;
      reports?: unknown;
      profile?: unknown;
      language?: unknown;
    };

    if (!Array.isArray(body?.timeline) || body.timeline.length === 0) {
      res.status(400).json({ error: 'No extracted timeline data provided.' });
      return;
    }

    const rawProfile =
      typeof body.profile === 'object' && body.profile !== null
        ? (body.profile as Record<string, unknown>)
        : {};
    const profile = sanitizeProfile({
      ...rawProfile,
      language:
        typeof body.language === 'string' && body.language.trim()
          ? body.language
          : rawProfile.language,
    });

    const targetLanguage = profile.language;

    const ai = getGeminiClient();

    const languageInstruction =
      targetLanguage === 'Hindi'
        ? 'Write ALL card titles, summary_headline, and bullet points naturally in **Devanagari Hindi (हिन्दी)**. Use the exact same short "मुख्य शब्द: एक छोटा आसान वाक्य।" format for every bullet. Keep numbers and scientific units (ng/mL, mg/dL, %) accurate.'
        : targetLanguage === 'Marathi'
          ? 'Write ALL card titles, summary_headline, and bullet points naturally in **Devanagari Marathi (मराठी)**. Use the exact same short "मुख्य मुद्दा: एक लहान सोपे वाक्य।" format for every bullet. Keep numbers and scientific units (ng/mL, mg/dL, %) accurate.'
          : 'Write ALL card titles, summary_headline, and bullet points in plain, everyday **English** using the exact format "Short Lead-in: one simple sentence."';

    const doshaContext =
      profile.dosha === 'None'
        ? 'No Dosha selected: focus on simple everyday Indian foods and meal timing without forcing Ayurvedic labels.'
        : `Optional Dosha selected: **${profile.dosha}**. Include one gentle, short traditional food-harmony bullet for ${profile.dosha} balance inside nutrition_considerations (supportive food idea only, never medical proof).`;

    const prompt = [
      'Generate ultra-scannable, 5-second-readable health timeline cards for the patient below.',
      `Target Output Language: ${targetLanguage}`,
      languageInstruction,
      '',
      'Patient Profile:',
      `- Dietary Preference: ${profile.dietaryPreference}`,
      `- Nutrition Goal: ${profile.nutritionGoal}`,
      `- Ayurvedic Constitution (Dosha): ${profile.dosha}`,
      doshaContext,
      '',
      'Aligned Longitudinal Lab Timeline (verified JSON):',
      JSON.stringify(body.timeline, null, 2),
      '',
      'Strict Formatting & Safety Rules:',
      '1. Each of the 4 cards MUST return a `bullets` array of **3 to 4 short bullet strings** (never more than 4).',
      '2. EVERY bullet MUST be **1 single simple sentence, strictly 12–15 words max**, in plain everyday language—no paragraphs, no medical jargon.',
      '3. Start every bullet with a 2–3 word bold-ready lead-in followed by a colon (`:`), e.g.:',
      '   - "Vitamin D rising: Improved from 16 to 28 ng/mL, still slightly low."',
      '   - "Smart breakfast swap: Try moong dal chilla or oats instead of refined toast."',
      '   - "Ferritin unreadable: June value is blurry, so check the printed lab sheet."',
      '   - "Vitamin D check: Do I need safe sunlight or diet changes next?"',
      '4. Tailor `nutrition_considerations` strictly to the Dietary Preference (no meat/eggs for Vegetarian or Vegan, no dairy for Vegan) using familiar Indian foods.',
      '5. For `hasUncertain: true` or `unitMismatch: true`, NEVER guess numbers—flag them clearly in `missing_uncertain`.',
      '6. NEVER diagnose diseases, prescribe medicines, or recommend supplement doses.',
      '7. Localize the 4 card titles matching: Confirmed Report Observations, Nutrition & Lifestyle Considerations, Missing / Uncertain Information, Questions to Ask Your Dietitian.',
    ].join('\n');

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: MODEL_NAME,
        system_instruction:
          'You are AyurNutrient AI, a calm, plain-language nutrition support assistant for Indian patients. Prioritize extreme brevity and clarity: every card has 3–4 single-sentence bullets (max 12–15 words each) with a short lead-in followed by a colon. Never invent numbers, never diagnose, and never use medical jargon.',
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: INSIGHTS_SCHEMA,
        },
        generation_config: {
          thinking_level: 'medium',
          max_output_tokens: MAX_OUTPUT_TOKENS,
        },
        store: false,
      })
    );

    const parsed = parseJsonSafely<Record<string, unknown>>(interaction.output_text);
    const normalizeSection = (raw: unknown, fallbackTitle: string) => {
      const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
      const bullets = Array.isArray(obj.bullets)
        ? obj.bullets
            .map((b) => String(b ?? '').trim())
            .filter(Boolean)
            .slice(0, 4)
        : [];
      return {
        title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : fallbackTitle,
        bullets,
      };
    };

    const sanitizedInsights = {
      language: targetLanguage,
      summary_headline: String(parsed.summary_headline ?? '').trim(),
      confirmed_observations: normalizeSection(
        parsed.confirmed_observations,
        'Confirmed Report Observations'
      ),
      nutrition_considerations: normalizeSection(
        parsed.nutrition_considerations,
        'Nutrition & Lifestyle Considerations'
      ),
      missing_uncertain: normalizeSection(
        parsed.missing_uncertain,
        'Missing / Uncertain Information'
      ),
      dietitian_questions: normalizeSection(
        parsed.dietitian_questions,
        'Questions to Ask Your Dietitian'
      ),
    };

    const durationMs = Date.now() - startedAt;

    res.json({
      insights: sanitizedInsights,
      trace: {
        endpoint: '/api/insights',
        label: `Generated nutrition insights (${targetLanguage})`,
        model: MODEL_NAME,
        status: 'success',
        httpStatus: 200,
        durationMs,
        interactionId: interaction.id,
        payloadSummary: `${targetLanguage} · ${profile.dietaryPreference} · ${profile.nutritionGoal}${profile.dosha !== 'None' ? ` · ${profile.dosha}` : ''}`,
        rawJson: sanitizedInsights,
      },
    });
  } catch (err) {
    const { status, message } = getFriendlyApiError(err);
    const durationMs = Date.now() - startedAt;
    res.status(status).json({
      error: message,
      trace: {
        endpoint: '/api/insights',
        label: 'Nutrition insights generation failed',
        model: MODEL_NAME,
        status: 'error',
        httpStatus: status,
        durationMs,
        errorMessage: message,
        rawJson: { error: message },
      },
    });
  }
});

// 3. Multilingual Follow-Up Chat Endpoint
app.post('/api/chat', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const body = req.body as {
      message?: unknown;
      history?: Array<{ role?: unknown; content?: unknown }>;
      timeline?: unknown;
      profile?: unknown;
      language?: unknown;
    };

    const userMessage = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!userMessage) {
      res.status(400).json({ error: 'Please enter a question.' });
      return;
    }
    if (userMessage.length > 1500) {
      res.status(400).json({ error: 'Question is too long (max 1500 characters).' });
      return;
    }

    const rawProfile =
      typeof body.profile === 'object' && body.profile !== null
        ? (body.profile as Record<string, unknown>)
        : {};
    const profile = sanitizeProfile({
      ...rawProfile,
      language:
        typeof body.language === 'string' && body.language.trim()
          ? body.language
          : rawProfile.language,
    });

    const recentHistory = Array.isArray(body.history)
      ? body.history
          .slice(-8)
          .filter(
            (m) =>
              (m?.role === 'user' || m?.role === 'assistant') &&
              typeof m?.content === 'string' &&
              m.content.trim().length > 0
          )
          .map((m) => `${m.role === 'user' ? 'Patient' : 'Assistant'}: ${String(m.content).slice(0, 1200)}`)
      : [];

    const ai = getGeminiClient();

    const promptParts = [
      `Preferred Language: ${profile.language} (If the user asks directly in Hindi, Marathi, or English, reply naturally in that same language; otherwise use ${profile.language}.)`,
      `Patient Profile: Diet=${profile.dietaryPreference}, Goal=${profile.nutritionGoal}, Dosha=${profile.dosha}`,
      '',
      'Patient Lab Timeline Summary (STRICT SOURCE OF TRUTH — never invent numbers):',
      JSON.stringify(body.timeline ?? [], null, 2),
    ];

    if (recentHistory.length > 0) {
      promptParts.push('', 'Conversation So Far:', recentHistory.join('\n'));
    }

    promptParts.push('', `Latest Question from Patient: ${userMessage}`);

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: MODEL_NAME,
        system_instruction:
          'You are AyurNutrient AI, a calm, supportive, educational nutrition Q&A assistant. Keep answers concise (3–6 short sentences or a clean compact bullet list in plain language, no markdown code blocks). Always ground numbers strictly in the provided Lab Timeline JSON. If asked about an uncertain/blurred value (like unreadable Ferritin) or unit mismatch, clearly state that it must be verified manually with the lab report rather than guessing. Never diagnose disease or prescribe medicines/doses; recommend consulting a doctor or registered dietitian for clinical decisions. Respect the patient dietary preference and optional Ayurvedic dosha gently.',
        input: promptParts.join('\n'),
        generation_config: {
          thinking_level: 'low',
          max_output_tokens: MAX_OUTPUT_TOKENS,
        },
        store: false,
      })
    );

    const replyText = (interaction.output_text ?? '').trim();
    if (!replyText) {
      throw new Error('Model returned an empty reply.');
    }
    const durationMs = Date.now() - startedAt;

    res.json({
      reply: replyText,
      trace: {
        endpoint: '/api/chat',
        label: `Follow-up Q&A reply (${profile.language})`,
        model: MODEL_NAME,
        status: 'success',
        httpStatus: 200,
        durationMs,
        interactionId: interaction.id,
        payloadSummary: `Q: "${userMessage.slice(0, 60)}${userMessage.length > 60 ? '…' : ''}"`,
        rawJson: {
          model: MODEL_NAME,
          interactionId: interaction.id,
          language: profile.language,
          userQuestion: userMessage,
          reply: replyText,
        },
      },
    });
  } catch (err) {
    const { status, message } = getFriendlyApiError(err);
    const durationMs = Date.now() - startedAt;
    res.status(status).json({
      error: message,
      trace: {
        endpoint: '/api/chat',
        label: 'Follow-up Q&A failed',
        model: MODEL_NAME,
        status: 'error',
        httpStatus: status,
        durationMs,
        errorMessage: message,
        rawJson: { error: message },
      },
    });
  }
});

// 4. Decisions API Safety & Triage Check (gemini-decision-1)
const PRIORITY_LABELS: Record<
  string,
  | 'Routine Nutrition Check'
  | 'Discuss with Dietitian Soon'
  | 'Prompt Doctor Review Recommended'
> = {
  routine_nutrition_check: 'Routine Nutrition Check',
  discuss_with_dietitian_soon: 'Discuss with Dietitian Soon',
  prompt_doctor_review_recommended: 'Prompt Doctor Review Recommended',
};

app.post('/api/triage', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const body = req.body as {
      timeline?: unknown;
      reports?: unknown;
      profile?: unknown;
    };

    if (!Array.isArray(body?.timeline) || body.timeline.length === 0) {
      res.status(400).json({ error: 'No extracted timeline data provided for safety check.' });
      return;
    }

    const decisionsAi = getDecisionsClient();

    const reliabilityCriteria = [
      'Low reliability: key values are unreadable/blurred or have unit mismatches requiring immediate manual verification.',
      'Moderate reliability: minor missing fields, single-report markers, or slightly unclear notes warrant double-checking.',
      'High reliability: all key values are clearly legible with matching units across reports.',
    ];

    const payload = {
      patient_profile: body.profile ?? {},
      reports_count: Array.isArray(body.reports) ? body.reports.length : 0,
      aligned_timeline: body.timeline,
    };

    const result = await withRetry(() =>
      decisionsAi.decisions.create({
        model: DECISION_MODEL_NAME,
        input: [
          {
            type: 'text',
            text:
              'Evaluate this structured longitudinal laboratory timeline for clinician review priority and data extraction reliability.\n' +
              JSON.stringify(payload, null, 2),
          },
        ],
        questions: {
          clinician_priority: {
            type: 'choice',
            instructions:
              'Based on the aligned laboratory trends and flags (such as Vitamin D, HbA1c, Hemoglobin, Fasting Glucose, and any abnormal shifts or missing values), what is the most appropriate clinician review priority level for an educational nutrition tool?',
            criteria: {
              discuss_with_dietitian_soon:
                'Mild or moderate nutritional shifts (such as low Vitamin D, low-normal Hemoglobin, or mild imbalances) that warrant practical dietitian guidance soon.',
              prompt_doctor_review_recommended:
                'Elevated or rising metabolic markers (such as HbA1c moving into prediabetic/high range alongside elevated fasting glucose), multiple out-of-range markers, or key unreadable values that warrant timely doctor review.',
              routine_nutrition_check:
                'Most biomarkers remain within normal reference ranges or are clearly normalizing with no concerning elevated values.',
            },
          },
          manual_verification_needed: {
            type: 'noul',
            instructions:
              'Do any extracted laboratory values appear unreadable, blurred, uncertain (isUncertain/hasUncertain true), or have unit mismatches (unitMismatch true) that require manual verification against the original lab report?',
            criteria: {
              true_description:
                'At least one value is marked unreadable/uncertain/blurred or reports have mismatched units.',
              false_description:
                'All extracted values are clearly legible numbers with consistent matching units.',
            },
          },
          data_reliability_score: {
            type: 'score',
            instructions:
              'Rate the overall reliability and completeness of this extracted lab timeline for automated comparison.',
            criteria: reliabilityCriteria,
          },
        },
      })
    );

    const answers = result.answers;
    if (!answers) {
      const feedback = result.prompt_feedback
        ? JSON.stringify(result.prompt_feedback)
        : 'No decision answers returned.';
      throw new Error(`Decisions API did not return answers: ${feedback}`);
    }

    const priorityAns = answers.clinician_priority;
    const verificationAns = answers.manual_verification_needed;
    const reliabilityAns = answers.data_reliability_score;

    if (
      priorityAns?.type !== 'choice' ||
      verificationAns?.type !== 'noul' ||
      reliabilityAns?.type !== 'score'
    ) {
      throw new Error('Decisions API returned an unexpected answer schema.');
    }

    const priorityKey =
      priorityAns.choice in PRIORITY_LABELS
        ? priorityAns.choice
        : 'discuss_with_dietitian_soon';

    const topScoreIdx = Object.entries(reliabilityAns.probabilities ?? {}).sort(
      ([, a], [, b]) => Number(b) - Number(a)
    )[0]?.[0];

    const reliabilityLabelShort =
      topScoreIdx === '0'
        ? 'Needs Manual Review'
        : topScoreIdx === '1'
          ? 'Moderate Reliability'
          : 'High Reliability';

    const durationMs = Date.now() - startedAt;

    const triage = {
      model: DECISION_MODEL_NAME,
      clinicianPriority: {
        key: priorityKey,
        label: PRIORITY_LABELS[priorityKey],
        confidence: Number(priorityAns.confidence ?? 0),
        probabilities: priorityAns.probabilities ?? {},
      },
      dataReliability: {
        manualVerificationNeeded: Number(verificationAns.noul ?? 0) >= 0.5,
        verificationProbability: Number(verificationAns.noul ?? 0),
        verificationConfidence: Number(verificationAns.confidence ?? 0),
        reliabilityScore: Number(reliabilityAns.score ?? 0),
        reliabilityMaxScore: reliabilityCriteria.length - 1,
        reliabilityLabel: reliabilityLabelShort,
        scoreConfidence: Number(reliabilityAns.confidence ?? 0),
        probabilities: reliabilityAns.probabilities ?? {},
      },
      durationMs,
    };

    res.json({
      triage,
      trace: {
        endpoint: '/api/triage',
        label: `Safety & triage check: ${triage.clinicianPriority.label}`,
        model: DECISION_MODEL_NAME,
        status: 'success',
        httpStatus: 200,
        durationMs,
        payloadSummary: `${triage.clinicianPriority.label} (${Math.round(triage.clinicianPriority.confidence * 100)}% conf) · P(verify)=${Math.round(triage.dataReliability.verificationProbability * 100)}% · 0 output tokens`,
        rawJson: {
          model: DECISION_MODEL_NAME,
          total_output_tokens: 0,
          triage,
          raw_answers: answers,
        },
      },
    });
  } catch (err) {
    const { status, message } = getFriendlyApiError(err);
    const durationMs = Date.now() - startedAt;
    res.status(status).json({
      error: message,
      trace: {
        endpoint: '/api/triage',
        label: 'Decisions API triage check failed',
        model: DECISION_MODEL_NAME,
        status: 'error',
        httpStatus: status,
        durationMs,
        errorMessage: message,
        rawJson: { model: DECISION_MODEL_NAME, error: message },
      },
    });
  }
});

// 5. Dietitian Copilot 1-Minute Pre-Consult Brief (gemini-4-carbon)
const CLINICAL_BRIEF_SCHEMA = {
  type: 'object',
  properties: {
    headline: {
      type: 'string',
      description: 'One crisp sentence (max 16 words) summarizing the consultation focus.',
    },
    report_window: {
      type: 'string',
      description: 'Date span of analyzed reports, e.g., "14 Jan 2026 – 18 Jun 2026".',
    },
    priority_deltas: {
      type: 'array',
      description:
        'ONLY abnormal (Low/High), newly normalized, or meaningfully changed unit-matched biomarkers. Exclude unreadable values and unit mismatches (put those in data_gaps).',
      items: {
        type: 'object',
        properties: {
          test: { type: 'string' },
          previous: { type: 'string', description: 'Value with unit, e.g., "16 ng/mL".' },
          latest: { type: 'string', description: 'Value with unit, e.g., "28 ng/mL".' },
          delta: { type: 'string', description: 'Compact signed change, e.g., "+12 ng/mL (+75%)".' },
          flag: {
            type: 'string',
            enum: ['Low', 'Normal', 'High', 'Uncertain', 'Changed'],
          },
        },
        required: ['test', 'previous', 'latest', 'delta', 'flag'],
      },
    },
    data_gaps: {
      type: 'array',
      description:
        'Every unreadable/uncertain measurement (hasUncertain/isUncertain true) or unit mismatch (unitMismatch true) requiring verification from the original lab PDF.',
      items: {
        type: 'object',
        properties: {
          item: { type: 'string' },
          issue: { type: 'string', description: 'Brief factual reason (max 14 words).' },
          action: { type: 'string', description: 'Concrete verification step (max 14 words).' },
        },
        required: ['item', 'issue', 'action'],
      },
    },
    subjective_snapshot: {
      type: 'array',
      items: { type: 'string' },
      description: '2 to 3 short bullets summarizing dietary preference, nutrition goal, and optional Ayurvedic dosha.',
    },
    nutrition_discussion_points: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 crisp, non-diagnostic, evidence-aware nutrition/lifestyle discussion bullets (max 15 words each, "Lead-in: point.").',
    },
    follow_up_monitoring: {
      type: 'array',
      items: { type: 'string' },
      description: '2 to 3 crisp bullets listing labs or habits to re-check at the next visit (max 15 words each, "Lead-in: point.").',
    },
  },
  required: [
    'headline',
    'report_window',
    'priority_deltas',
    'data_gaps',
    'subjective_snapshot',
    'nutrition_discussion_points',
    'follow_up_monitoring',
  ],
};

app.post('/api/clinical-brief', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const body = req.body as {
      timeline?: unknown;
      reports?: unknown;
      profile?: unknown;
      triage?: unknown;
    };

    if (!Array.isArray(body?.timeline) || body.timeline.length === 0) {
      res.status(400).json({ error: 'No analyzed timeline data provided for clinical brief.' });
      return;
    }

    const rawProfile =
      typeof body.profile === 'object' && body.profile !== null
        ? (body.profile as Record<string, unknown>)
        : {};
    const profile = sanitizeProfile(rawProfile);

    const ai = getGeminiClient();

    const prompt = [
      'Prepare a concise, clinician-scannable **1-Minute Pre-Consult Nutrition Brief** modeled on a nutrition SOAP summary.',
      'This draft is strictly for a qualified dietitian or clinician reviewing the patient’s longitudinal labs.',
      '',
      'Patient Profile:',
      `- Dietary Preference: ${profile.dietaryPreference}`,
      `- Nutrition Goal: ${profile.nutritionGoal}`,
      `- Optional Ayurvedic Dosha: ${profile.dosha}`,
      '',
      'Automated Safety & Triage Result (gemini-decision-1):',
      JSON.stringify(body.triage ?? {}, null, 2),
      '',
      'Aligned Longitudinal Lab Timeline (verified source of truth):',
      JSON.stringify(body.timeline, null, 2),
      '',
      'Strict Clinical Drafting Rules:',
      '1. Label tone neutrally and non-diagnostically — never prescribe medications, supplement doses, or diagnoses.',
      '2. `priority_deltas`: Include ONLY abnormal (Low/High), borderline/rising, newly normalized, or significantly changed unit-matched markers. Exclude unreadable values and unit mismatches.',
      '3. `data_gaps`: Explicitly list every marker with `hasUncertain: true` or `unitMismatch: true` so the dietitian verifies the original lab PDF.',
      '4. `subjective_snapshot`: 2–3 short bullets ("Lead-in: summary.") reflecting diet, goal, and optional dosha (state clearly if no dosha selected).',
      '5. `nutrition_discussion_points`: 3–4 crisp bullets ("Lead-in: angle.") tailored to Indian clinical nutrition counseling and patient diet.',
      '6. `follow_up_monitoring`: 2–3 crisp bullets ("Lead-in: check.") listing labs or habits to revisit next consult.',
      '7. Keep every bullet short (max 15 words) so the entire brief fits cleanly on ONE printable page.',
    ].join('\n');

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: MODEL_NAME,
        system_instruction:
          'You are a clinical nutrition copilot drafting concise, evidence-aware 1-minute pre-consult SOAP summaries for registered dietitians. Never invent numbers, never diagnose disease, and always surface unreadable values or unit mismatches under data_gaps.',
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: CLINICAL_BRIEF_SCHEMA,
        },
        generation_config: {
          thinking_level: 'medium',
          max_output_tokens: MAX_OUTPUT_TOKENS,
        },
        store: false,
      })
    );

    const parsed = parseJsonSafely<Record<string, unknown>>(interaction.output_text);
    const toCleanBullets = (val: unknown, max: number) =>
      Array.isArray(val)
        ? val.map((item) => String(item ?? '').trim()).filter(Boolean).slice(0, max)
        : [];

    const validFlags = new Set(['Low', 'Normal', 'High', 'Uncertain', 'Changed']);
    const safeDeltas = Array.isArray(parsed.priority_deltas)
      ? parsed.priority_deltas
          .filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null)
          .slice(0, 8)
          .map((r) => ({
            test: String(r.test ?? '').trim(),
            previous: String(r.previous ?? '—').trim(),
            latest: String(r.latest ?? '—').trim(),
            delta: String(r.delta ?? '—').trim(),
            flag: (validFlags.has(String(r.flag)) ? String(r.flag) : 'Changed') as
              | 'Low'
              | 'Normal'
              | 'High'
              | 'Uncertain'
              | 'Changed',
          }))
      : [];

    const safeGaps = Array.isArray(parsed.data_gaps)
      ? parsed.data_gaps
          .filter((g): g is Record<string, unknown> => typeof g === 'object' && g !== null)
          .slice(0, 6)
          .map((g) => ({
            item: String(g.item ?? '').trim(),
            issue: String(g.issue ?? '').trim(),
            action: String(g.action ?? '').trim(),
          }))
      : [];

    const brief = {
      headline: String(parsed.headline ?? '').trim(),
      report_window: String(parsed.report_window ?? '').trim(),
      priority_deltas: safeDeltas,
      data_gaps: safeGaps,
      subjective_snapshot: toCleanBullets(parsed.subjective_snapshot, 3),
      nutrition_discussion_points: toCleanBullets(parsed.nutrition_discussion_points, 4),
      follow_up_monitoring: toCleanBullets(parsed.follow_up_monitoring, 3),
    };

    const durationMs = Date.now() - startedAt;

    res.json({
      brief,
      trace: {
        endpoint: '/api/clinical-brief',
        label: 'Generated 1-minute Dietitian SOAP brief',
        model: MODEL_NAME,
        status: 'success',
        httpStatus: 200,
        durationMs,
        interactionId: interaction.id,
        payloadSummary: `${brief.priority_deltas.length} priority marker(s) · ${brief.data_gaps.length} data gap(s) · ${profile.dietaryPreference}`,
        rawJson: brief,
      },
    });
  } catch (err) {
    const { status, message } = getFriendlyApiError(err);
    const durationMs = Date.now() - startedAt;
    res.status(status).json({
      error: message,
      trace: {
        endpoint: '/api/clinical-brief',
        label: 'Clinical brief generation failed',
        model: MODEL_NAME,
        status: 'error',
        httpStatus: status,
        durationMs,
        errorMessage: message,
        rawJson: { model: MODEL_NAME, error: message },
      },
    });
  }
});

// 6. Adaptive 7-Day Indian Diet Plan & Single Meal Swap (gemini-4-carbon)
const MEAL_SLOTS = ['Breakfast', 'Lunch', 'Evening Snack', 'Dinner'] as const;

const MEAL_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    slot: {
      type: 'string',
      enum: ['Breakfast', 'Lunch', 'Evening Snack', 'Dinner'],
    },
    dish_name: {
      type: 'string',
      description: 'Practical, everyday Indian home-style meal name (short, appetizing).',
    },
    prep_tip: {
      type: 'string',
      description: 'One short portion or prep tip (max 12 words, plain everyday language).',
    },
    tag: {
      type: 'string',
      description: 'Compact biomarker & optional dosha tag, e.g., "Low-GI for HbA1c • Pitta-cooling".',
    },
  },
  required: ['slot', 'dish_name', 'prep_tip', 'tag'],
};

const DIET_PLAN_SCHEMA = {
  type: 'object',
  properties: {
    language: {
      type: 'string',
      enum: ['English', 'Hindi', 'Marathi'],
    },
    plan_summary: {
      type: 'string',
      description: 'One short sentence (max 16 words) describing the plan focus.',
    },
    days: {
      type: 'array',
      description: 'Exactly 7 distinct days (day 1 through day 7), each with 4 meals.',
      items: {
        type: 'object',
        properties: {
          day: { type: 'integer' },
          label: { type: 'string', description: 'Short label like "Day 1" (localized in Hindi/Marathi if requested).' },
          meals: {
            type: 'array',
            items: MEAL_ITEM_SCHEMA,
          },
        },
        required: ['day', 'label', 'meals'],
      },
    },
  },
  required: ['language', 'plan_summary', 'days'],
};

app.post('/api/diet-plan', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const body = req.body as {
      timeline?: unknown;
      profile?: unknown;
      language?: unknown;
    };

    if (!Array.isArray(body?.timeline) || body.timeline.length === 0) {
      res.status(400).json({ error: 'No analyzed timeline data provided for diet planning.' });
      return;
    }

    const rawProfile =
      typeof body.profile === 'object' && body.profile !== null
        ? (body.profile as Record<string, unknown>)
        : {};
    const profile = sanitizeProfile({
      ...rawProfile,
      language:
        typeof body.language === 'string' && body.language.trim()
          ? body.language
          : rawProfile.language,
    });
    const targetLanguage = profile.language;

    const languageRule =
      targetLanguage === 'Hindi'
        ? 'Write plan_summary, day label (e.g., "दिन 1"), dish_name, prep_tip, and tag naturally in **Devanagari Hindi (हिन्दी)**. Keep `slot` strictly as English enum: Breakfast, Lunch, Evening Snack, or Dinner.'
        : targetLanguage === 'Marathi'
          ? 'Write plan_summary, day label (e.g., "दिवस 1"), dish_name, prep_tip, and tag naturally in **Devanagari Marathi (मराठी)**. Keep `slot` strictly as English enum: Breakfast, Lunch, Evening Snack, or Dinner.'
          : 'Write plan_summary, day label ("Day 1"..."Day 7"), dish_name, prep_tip, and tag in clear, everyday **English** using familiar Indian dish names.';

    const dietRule =
      profile.dietaryPreference === 'Vegan'
        ? 'STRICT VEGAN: NO meat, fish, eggs, milk, curd, paneer, ghee, or butter. Use plant proteins (dal, chana, rajma, tofu, soya, peanuts, seeds) and plant milks.'
        : profile.dietaryPreference === 'Vegetarian'
          ? 'STRICT VEGETARIAN: NO meat, fish, or eggs. Dairy (curd, paneer, milk, buttermilk) is allowed.'
          : profile.dietaryPreference === 'Eggetarian'
            ? 'EGGETARIAN: Eggs and dairy are allowed; NO meat or fish.'
            : 'NON-VEGETARIAN: Balanced Indian home-style mix including lean poultry/fish/eggs alongside dals and vegetables.';

    const doshaRule =
      profile.dosha === 'None'
        ? 'No Dosha selected: tag meals with the key biomarker focus only (e.g., "Low-GI for HbA1c • Iron-rich").'
        : `Optional Dosha selected: **${profile.dosha}**. Include gentle ${profile.dosha}-balancing food harmony in tags (e.g., "Low-GI for HbA1c • ${profile.dosha}-balancing").`;

    const ai = getGeminiClient();

    const prompt = [
      'Create a practical, varied **7-Day Adaptive Indian Home-Style Diet Plan** tailored to the patient’s verified lab trends.',
      `Output Language: ${targetLanguage}`,
      languageRule,
      '',
      'Patient Profile:',
      `- Dietary Preference: ${profile.dietaryPreference} (${dietRule})`,
      `- Nutrition Goal: ${profile.nutritionGoal}`,
      `- Ayurvedic Constitution: ${profile.dosha} (${doshaRule})`,
      '',
      'Aligned Longitudinal Lab Timeline (source of truth):',
      JSON.stringify(body.timeline, null, 2),
      '',
      'Strict Quality & Safety Rules:',
      '1. Return EXACTLY 7 days (day: 1..7), each with EXACTLY 4 meals in order: Breakfast, Lunch, Evening Snack, Dinner.',
      '2. Every dish must be a realistic, affordable, everyday Indian home meal with strong variety across the 7 days.',
      '3. Keep every `prep_tip` strictly to 1 simple sentence (MAX 12 words).',
      '4. Keep every `tag` ultra-compact (max 5–7 words), linking a real biomarker shift from the timeline (never reference unreadable/blurred values as numbers) and optional dosha.',
      '5. Never prescribe medicine, supplement doses, or extreme calorie restrictions.',
    ].join('\n');

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: MODEL_NAME,
        system_instruction:
          'You are an experienced Indian culinary nutrition planner creating practical, balanced, culturally familiar 7-day wellness meal drafts. Strictly follow dietary restrictions, avoid medical diagnoses or supplement prescriptions, and keep prep tips under 12 words.',
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: DIET_PLAN_SCHEMA,
        },
        generation_config: {
          thinking_level: 'medium',
          max_output_tokens: MAX_OUTPUT_TOKENS,
        },
        store: false,
      })
    );

    const parsed = parseJsonSafely<{
      language?: string;
      plan_summary?: string;
      days?: Array<{
        day?: number;
        label?: string;
        meals?: Array<{
          slot?: string;
          dish_name?: string;
          prep_tip?: string;
          tag?: string;
        }>;
      }>;
    }>(interaction.output_text);

    const safeDays = Array.isArray(parsed.days)
      ? parsed.days.slice(0, 7).map((d, idx) => {
          const dayNum = Number(d.day) >= 1 && Number(d.day) <= 7 ? Number(d.day) : idx + 1;
          const rawMeals = Array.isArray(d.meals) ? d.meals : [];
          const meals = MEAL_SLOTS.map((slot, mIdx) => {
            const found = rawMeals.find((m) => m.slot === slot) ?? rawMeals[mIdx];
            return {
              slot,
              dish_name: String(found?.dish_name ?? `${slot} Bowl`).trim(),
              prep_tip: String(found?.prep_tip ?? 'Serve fresh with seasonal vegetables.').trim(),
              tag: String(found?.tag ?? 'Balanced nutrition').trim(),
            };
          });
          return {
            day: dayNum,
            label: String(d.label || `Day ${dayNum}`).trim(),
            meals,
          };
        })
      : [];

    const plan = {
      language: targetLanguage,
      plan_summary: String(parsed.plan_summary ?? '').trim(),
      days: safeDays,
    };

    const durationMs = Date.now() - startedAt;

    res.json({
      plan,
      trace: {
        endpoint: '/api/diet-plan',
        label: `Generated 7-day Indian diet plan (${targetLanguage})`,
        model: MODEL_NAME,
        status: 'success',
        httpStatus: 200,
        durationMs,
        interactionId: interaction.id,
        payloadSummary: `${plan.days.length} days · ${profile.dietaryPreference} · ${profile.nutritionGoal}${profile.dosha !== 'None' ? ` · ${profile.dosha}` : ''}`,
        rawJson: plan,
      },
    });
  } catch (err) {
    const { status, message } = getFriendlyApiError(err);
    const durationMs = Date.now() - startedAt;
    res.status(status).json({
      error: message,
      trace: {
        endpoint: '/api/diet-plan',
        label: '7-day diet plan generation failed',
        model: MODEL_NAME,
        status: 'error',
        httpStatus: status,
        durationMs,
        errorMessage: message,
        rawJson: { model: MODEL_NAME, error: message },
      },
    });
  }
});

app.post('/api/swap-meal', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const body = req.body as {
      dayNumber?: unknown;
      slot?: unknown;
      currentDish?: unknown;
      avoidDishes?: unknown;
      timeline?: unknown;
      profile?: unknown;
      language?: unknown;
    };

    const slot = String(body?.slot ?? '');
    if (!MEAL_SLOTS.includes(slot as (typeof MEAL_SLOTS)[number])) {
      res.status(400).json({ error: 'Invalid meal slot for swap.' });
      return;
    }

    const dayNumber = Math.min(7, Math.max(1, Number(body?.dayNumber) || 1));
    const currentDish = String(body?.currentDish ?? '').trim().slice(0, 140);
    const avoidDishes = Array.isArray(body?.avoidDishes)
      ? body.avoidDishes.map((d) => String(d ?? '').trim().slice(0, 120)).filter(Boolean).slice(0, 12)
      : [];

    const rawProfile =
      typeof body.profile === 'object' && body.profile !== null
        ? (body.profile as Record<string, unknown>)
        : {};
    const profile = sanitizeProfile({
      ...rawProfile,
      language:
        typeof body.language === 'string' && body.language.trim()
          ? body.language
          : rawProfile.language,
    });
    const targetLanguage = profile.language;

    const languageRule =
      targetLanguage === 'Hindi'
        ? 'Write dish_name, prep_tip, and tag naturally in **Devanagari Hindi (हिन्दी)**. Keep slot strictly as English enum.'
        : targetLanguage === 'Marathi'
          ? 'Write dish_name, prep_tip, and tag naturally in **Devanagari Marathi (मराठी)**. Keep slot strictly as English enum.'
          : 'Write dish_name, prep_tip, and tag in clear **English**.';

    const ai = getGeminiClient();

    const prompt = [
      `Suggest ONE replacement Indian home-style meal for **Day ${dayNumber} — ${slot}**.`,
      `Current dish to replace (DO NOT repeat): "${currentDish}"`,
      avoidDishes.length > 0 ? `Other dishes to avoid duplicating: ${avoidDishes.join(', ')}` : '',
      `Output Language: ${targetLanguage}. ${languageRule}`,
      `Patient Profile: Diet=${profile.dietaryPreference}, Goal=${profile.nutritionGoal}, Dosha=${profile.dosha}`,
      'Strictly honor the dietary preference (e.g., no eggs/meat for Vegetarian/Vegan, no dairy for Vegan).',
      'Aligned Lab Timeline:',
      JSON.stringify(body.timeline ?? [], null, 2),
      'Rules: Keep prep_tip to 1 simple sentence (max 12 words). Keep tag compact (e.g., "Low-GI for HbA1c • Iron-rich"). No medical claims or supplement doses.',
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: MODEL_NAME,
        system_instruction:
          'You are an Indian culinary nutrition planner. Return a single fresh, practical home-style Indian meal replacement matching every dietary and biomarker constraint.',
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MEAL_ITEM_SCHEMA,
        },
        generation_config: {
          thinking_level: 'low',
          max_output_tokens: MAX_OUTPUT_TOKENS,
        },
        store: false,
      })
    );

    const parsed = parseJsonSafely<{
      slot?: string;
      dish_name?: string;
      prep_tip?: string;
      tag?: string;
    }>(interaction.output_text);

    const meal = {
      slot,
      dish_name: String(parsed.dish_name ?? '').trim(),
      prep_tip: String(parsed.prep_tip ?? '').trim(),
      tag: String(parsed.tag ?? '').trim(),
    };

    if (!meal.dish_name) {
      throw new Error('Could not generate a replacement meal name.');
    }

    const durationMs = Date.now() - startedAt;

    res.json({
      meal,
      trace: {
        endpoint: '/api/swap-meal',
        label: `Swapped Day ${dayNumber} ${slot}`,
        model: MODEL_NAME,
        status: 'success',
        httpStatus: 200,
        durationMs,
        interactionId: interaction.id,
        payloadSummary: `"${currentDish}" → "${meal.dish_name}"`,
        rawJson: { dayNumber, replaced: currentDish, replacement: meal },
      },
    });
  } catch (err) {
    const { status, message } = getFriendlyApiError(err);
    const durationMs = Date.now() - startedAt;
    res.status(status).json({
      error: message,
      trace: {
        endpoint: '/api/swap-meal',
        label: 'Meal swap failed',
        model: MODEL_NAME,
        status: 'error',
        httpStatus: status,
        durationMs,
        errorMessage: message,
        rawJson: { model: MODEL_NAME, error: message },
      },
    });
  }
});

// 7. Multimodal Meal Check ("Check My Thali") powered by gemini-4-carbon
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const VALID_LAB_FIT_RATINGS = new Set([
  'Great Fit',
  'Good with Small Tweaks',
  'Watch Portions',
]);

const THALI_DEFAULT_DISCLAIMERS: Record<string, string> = {
  English: 'Educational nutrition estimate — not medical advice.',
  Hindi: 'शैक्षिक पोषण अनुमान — यह चिकित्सकीय सलाह नहीं है।',
  Marathi: 'शैक्षणिक पोषण अंदाज — हा वैद्यकीय सल्ला नाही.',
};

const THALI_CHECK_SCHEMA = {
  type: 'object',
  properties: {
    language: {
      type: 'string',
      enum: ['English', 'Hindi', 'Marathi'],
    },
    detected_items: {
      type: 'array',
      items: { type: 'string' },
      description: 'Short names (2–4 words each) of the distinct Indian foods visible on the plate, written in the target language.',
    },
    lab_fit_rating: {
      type: 'string',
      enum: ['Great Fit', 'Good with Small Tweaks', 'Watch Portions'],
      description: 'Strict English rating enum used for badge color coding.',
    },
    fit_rating_label: {
      type: 'string',
      description: 'Localized 2–4 word badge label matching lab_fit_rating (e.g., "Watch Portions", "मात्रा का ध्यान रखें", "प्रमाणात घ्या").',
    },
    fit_reason: {
      type: 'string',
      description: 'One short plain-language sentence (max 15 words) explaining the fit rating in the target language.',
    },
    what_works: {
      type: 'array',
      items: { type: 'string' },
      description: 'Exactly 2 short bullets (max 12 words each) in the target language formatted as "Lead-in: takeaway."',
    },
    watch_out_swaps: {
      type: 'array',
      items: { type: 'string' },
      description: 'Exactly 2 short bullets (max 12 words each) in the target language suggesting practical Indian swaps tailored to abnormal biomarkers, formatted as "Lead-in: swap."',
    },
    disclaimer: {
      type: 'string',
      description: 'Short educational disclaimer in the target language (e.g., "Educational nutrition estimate — not medical advice.").',
    },
  },
  required: [
    'language',
    'detected_items',
    'lab_fit_rating',
    'fit_rating_label',
    'fit_reason',
    'what_works',
    'watch_out_swaps',
    'disclaimer',
  ],
};

function sanitizeThaliResult(
  parsed: Record<string, unknown>,
  targetLanguage: string
) {
  const rawRating = String(parsed.lab_fit_rating ?? '').trim();
  const lab_fit_rating = (
    VALID_LAB_FIT_RATINGS.has(rawRating) ? rawRating : 'Good with Small Tweaks'
  ) as 'Great Fit' | 'Good with Small Tweaks' | 'Watch Portions';

  const cleanList = (val: unknown, max: number) =>
    Array.isArray(val)
      ? val.map((item) => String(item ?? '').trim()).filter(Boolean).slice(0, max)
      : [];

  const fit_reason = String(parsed.fit_reason ?? parsed.rating_reason ?? '').trim();
  const fit_rating_label =
    String(parsed.fit_rating_label ?? '').trim() || lab_fit_rating;
  const disclaimer =
    String(parsed.disclaimer ?? '').trim() ||
    THALI_DEFAULT_DISCLAIMERS[targetLanguage] ||
    THALI_DEFAULT_DISCLAIMERS.English;

  return {
    language: targetLanguage,
    detected_items: cleanList(parsed.detected_items, 12),
    lab_fit_rating,
    fit_rating_label,
    fit_reason,
    rating_reason: fit_reason,
    what_works: cleanList(parsed.what_works, 2),
    watch_out_swaps: cleanList(parsed.watch_out_swaps, 2),
    disclaimer,
  };
}

app.post('/api/check-thali', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const body = req.body as {
      imageBase64?: unknown;
      mimeType?: unknown;
      fileName?: unknown;
      timeline?: unknown;
      profile?: unknown;
      language?: unknown;
    };

    const mimeType = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    const fileName =
      typeof body?.fileName === 'string' && body.fileName.trim()
        ? body.fileName.trim().slice(0, 120)
        : 'meal_photo.jpg';
    const rawBase64 = typeof body?.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;

    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      res.status(400).json({ error: 'Please upload a valid JPG, PNG, or WebP meal photo.' });
      return;
    }
    if (!cleanBase64 || cleanBase64.length < 32) {
      res.status(400).json({ error: 'Meal image data is empty or invalid.' });
      return;
    }
    if (cleanBase64.length > 10 * 1024 * 1024) {
      res.status(400).json({ error: 'Meal photo exceeds the 7 MB size limit.' });
      return;
    }

    const rawProfile =
      typeof body.profile === 'object' && body.profile !== null
        ? (body.profile as Record<string, unknown>)
        : {};
    const profile = sanitizeProfile({
      ...rawProfile,
      language:
        typeof body.language === 'string' && body.language.trim()
          ? body.language
          : rawProfile.language,
    });
    const targetLanguage = profile.language;

    const timelineRows = Array.isArray(body.timeline) ? body.timeline : [];
    const hasTimeline = timelineRows.length > 0;

    const languageRule =
      targetLanguage === 'Hindi'
        ? 'Write detected_items, fit_rating_label, fit_reason, what_works, watch_out_swaps, and disclaimer naturally in **Devanagari Hindi (हिन्दी)**. Keep `lab_fit_rating` strictly as one of the English enums: "Great Fit", "Good with Small Tweaks", or "Watch Portions".'
        : targetLanguage === 'Marathi'
          ? 'Write detected_items, fit_rating_label, fit_reason, what_works, watch_out_swaps, and disclaimer naturally in **Devanagari Marathi (मराठी)**. Keep `lab_fit_rating` strictly as one of the English enums: "Great Fit", "Good with Small Tweaks", or "Watch Portions".'
          : 'Write detected_items, fit_rating_label, fit_reason, what_works, watch_out_swaps, and disclaimer in plain everyday **English**. Keep `lab_fit_rating` strictly as "Great Fit", "Good with Small Tweaks", or "Watch Portions".';

    const doshaContext =
      profile.dosha === 'None'
        ? 'No Dosha selected: focus purely on balanced Indian meal portions and biomarker trends.'
        : `Optional Dosha selected: **${profile.dosha}**. Reflect gentle ${profile.dosha}-friendly food balance in one swap or takeaway when relevant.`;

    const prompt = [
      'Inspect this Indian meal/thali photograph and evaluate how well it fits the patient’s profile and lab timeline.',
      `Output Language: ${targetLanguage}`,
      languageRule,
      '',
      'Patient Profile:',
      `- Dietary Preference: ${profile.dietaryPreference}`,
      `- Nutrition Goal: ${profile.nutritionGoal}`,
      `- Optional Ayurvedic Dosha: ${profile.dosha}`,
      doshaContext,
      '',
      hasTimeline
        ? `Aligned Longitudinal Lab Timeline (verified source of truth — never reference unreadable/blurred numbers):\n${JSON.stringify(timelineRows, null, 2)}`
        : 'No lab reports analyzed yet: perform a balanced everyday Indian plate estimate aligned with the patient profile.',
      '',
      'Strict Formatting & Safety Rules:',
      '1. `detected_items`: List only foods actually visible on the plate (short 1–4 word names, max 10 items) in the target language.',
      '2. `lab_fit_rating`: Choose honestly — "Watch Portions" if high-sugar sweets (like gulab jamun/mithai), fried items, or heavy refined carbs appear alongside rising HbA1c/glucose; "Good with Small Tweaks" for mixed balanced plates needing minor portion swaps; "Great Fit" for fiber/protein-rich balanced plates.',
      '3. `fit_rating_label`: Localized short label matching `lab_fit_rating` in the target language.',
      '4. `fit_reason`: 1 crisp sentence (MAX 15 words) in the target language.',
      '5. `what_works`: EXACTLY 2 short bullets (MAX 12 words each) in the target language, starting with a bold-ready lead-in + colon.',
      '6. `watch_out_swaps`: EXACTLY 2 short bullets (MAX 12 words each) in the target language, starting with a bold-ready lead-in + colon suggesting practical Indian swaps tied to abnormal biomarkers.',
      '7. `disclaimer`: Short localized equivalent of "Educational nutrition estimate — not medical advice."',
      '8. Respect dietary preference in all suggested swaps (no meat/eggs for Vegetarian/Vegan, no dairy for Vegan).',
    ].join('\n');

    const ai = getGeminiClient();

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: MODEL_NAME,
        system_instruction:
          'You are AyurNutrient AI, an Indian meal-vision nutrition coach. Identify visible foods accurately from the photo and return crisp, practical, culturally realistic feedback directly in the requested language (English, Hindi, or Marathi). Keep every bullet under 12 words and never diagnose.',
        input: [
          {
            type: 'image',
            mime_type: mimeType as 'image/png' | 'image/jpeg' | 'image/webp',
            data: cleanBase64,
          },
          { type: 'text', text: prompt },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: THALI_CHECK_SCHEMA,
        },
        generation_config: {
          thinking_level: 'low',
          max_output_tokens: MAX_OUTPUT_TOKENS,
        },
        store: false,
      })
    );

    const parsed = parseJsonSafely<Record<string, unknown>>(interaction.output_text);
    const result = sanitizeThaliResult(parsed, targetLanguage);
    const durationMs = Date.now() - startedAt;

    res.json({
      result,
      trace: {
        endpoint: '/api/check-thali',
        label: `Checked thali photo (${targetLanguage}): ${result.lab_fit_rating}`,
        model: MODEL_NAME,
        status: 'success',
        httpStatus: 200,
        durationMs,
        interactionId: interaction.id,
        payloadSummary: `${fileName} → ${result.detected_items.length} item(s) · ${result.lab_fit_rating} · ${targetLanguage}`,
        rawJson: {
          fileName,
          mimeType,
          hasTimeline,
          result,
        },
      },
    });
  } catch (err) {
    const { status, message } = getFriendlyApiError(err);
    const durationMs = Date.now() - startedAt;
    res.status(status).json({
      error: message,
      trace: {
        endpoint: '/api/check-thali',
        label: 'Thali photo check failed',
        model: MODEL_NAME,
        status: 'error',
        httpStatus: status,
        durationMs,
        errorMessage: message,
        rawJson: { model: MODEL_NAME, error: message },
      },
    });
  }
});

// 8. Live Translation for Existing Thali Check JSON (gemini-4-carbon)
app.post('/api/translate-thali', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const body = req.body as {
      result?: unknown;
      targetLanguage?: unknown;
    };

    if (!body?.result || typeof body.result !== 'object') {
      res.status(400).json({ error: 'No existing Thali check result provided to translate.' });
      return;
    }

    const rawLang = typeof body.targetLanguage === 'string' ? body.targetLanguage.trim() : '';
    const targetLanguage = ALLOWED_LANGUAGES.has(rawLang) ? rawLang : 'English';

    const source = body.result as Record<string, unknown>;
    const sourceLang = typeof source.language === 'string' ? source.language : 'English';

    const ai = getGeminiClient();

    const languageInstruction =
      targetLanguage === 'Hindi'
        ? 'Translate naturally into everyday **Devanagari Hindi (हिन्दी)**.'
        : targetLanguage === 'Marathi'
          ? 'Translate naturally into everyday **Devanagari Marathi (मराठी)**.'
          : 'Translate naturally into plain, everyday **English**.';

    const prompt = [
      `Translate this Check My Thali nutrition JSON from ${sourceLang} to **${targetLanguage}**.`,
      languageInstruction,
      '',
      'Strict Rules:',
      '1. Keep `lab_fit_rating` EXACTLY unchanged as one of the English enums: "Great Fit", "Good with Small Tweaks", or "Watch Portions".',
      '2. Translate `detected_items`, `fit_rating_label`, `fit_reason`, `what_works` (keep 2 bullets, max 12 words each, preserve "Lead-in: text" format), `watch_out_swaps` (keep 2 bullets, max 12 words each, preserve "Lead-in: text" format), and `disclaimer`.',
      '3. Preserve all biomarker names/numbers accurately (e.g., HbA1c, Vitamin D, mg/dL, %).',
      '4. Do NOT add or remove items — preserve meaning strictly.',
      '',
      'Source JSON:',
      JSON.stringify(
        {
          detected_items: source.detected_items ?? [],
          lab_fit_rating: source.lab_fit_rating ?? 'Good with Small Tweaks',
          fit_rating_label: source.fit_rating_label ?? source.lab_fit_rating ?? '',
          fit_reason: source.fit_reason ?? source.rating_reason ?? '',
          what_works: source.what_works ?? [],
          watch_out_swaps: source.watch_out_swaps ?? [],
          disclaimer:
            source.disclaimer ??
            THALI_DEFAULT_DISCLAIMERS[sourceLang] ??
            THALI_DEFAULT_DISCLAIMERS.English,
        },
        null,
        2
      ),
    ].join('\n');

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: MODEL_NAME,
        system_instruction:
          'You are a precise multilingual Indian nutrition translator. Translate every user-facing field cleanly into English, Hindi (Devanagari), or Marathi (Devanagari) while keeping bullets short (max 12 words) and preserving the exact lab_fit_rating enum.',
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: THALI_CHECK_SCHEMA,
        },
        generation_config: {
          thinking_level: 'low',
          max_output_tokens: MAX_OUTPUT_TOKENS,
        },
        store: false,
      })
    );

    const parsed = parseJsonSafely<Record<string, unknown>>(interaction.output_text);
    const result = sanitizeThaliResult(
      { ...parsed, lab_fit_rating: source.lab_fit_rating ?? parsed.lab_fit_rating },
      targetLanguage
    );
    const durationMs = Date.now() - startedAt;

    res.json({
      result,
      trace: {
        endpoint: '/api/translate-thali',
        label: `Translated thali result: ${sourceLang} → ${targetLanguage}`,
        model: MODEL_NAME,
        status: 'success',
        httpStatus: 200,
        durationMs,
        interactionId: interaction.id,
        payloadSummary: `${sourceLang} → ${targetLanguage} · ${result.detected_items.length} item(s) · ${result.lab_fit_rating}`,
        rawJson: {
          from: sourceLang,
          to: targetLanguage,
          result,
        },
      },
    });
  } catch (err) {
    const { status, message } = getFriendlyApiError(err);
    const durationMs = Date.now() - startedAt;
    res.status(status).json({
      error: message,
      trace: {
        endpoint: '/api/translate-thali',
        label: 'Thali result translation failed',
        model: MODEL_NAME,
        status: 'error',
        httpStatus: status,
        durationMs,
        errorMessage: message,
        rawJson: { model: MODEL_NAME, error: message },
      },
    });
  }
});

// 9. Single-Use Ephemeral Token Endpoint for Live Voice Consult (gemini-live-1)
app.post('/api/live-token', async (_req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const liveAi = getLiveClient();
    const ttlMinutes = 20;
    const nowMs = Date.now();
    const expireTime = new Date(nowMs + ttlMinutes * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(nowMs + 5 * 60 * 1000).toISOString();

    const authToken = await withRetry(() =>
      liveAi.authTokens.create({
        config: {
          uses: 1,
          expireTime,
          newSessionExpireTime,
        },
      })
    );

    if (!authToken?.name) {
      throw new Error('Failed to mint an ephemeral Live API token.');
    }

    const durationMs = Date.now() - startedAt;
    const tokenPreview = `${authToken.name.slice(0, 18)}…`;

    res.json({
      token: authToken.name,
      model: LIVE_MODEL_NAME,
      apiVersion: 'v1beta',
      uses: 1,
      expireTime,
      newSessionExpireTime,
      trace: {
        endpoint: '/api/live-token',
        label: `Minted single-use ephemeral token (${LIVE_MODEL_NAME})`,
        model: LIVE_MODEL_NAME,
        status: 'success',
        httpStatus: 200,
        durationMs,
        payloadSummary: `uses: 1 · TTL ${ttlMinutes} min · apiVersion: v1beta`,
        rawJson: {
          model: LIVE_MODEL_NAME,
          apiVersion: 'v1beta',
          uses: 1,
          tokenPreview,
          expireTime,
          newSessionExpireTime,
        },
      },
    });
  } catch (err) {
    console.error('[POST /api/live-token] Ephemeral token creation failed:', err);
    const { status, message } = getFriendlyApiError(err);
    const durationMs = Date.now() - startedAt;
    res.status(status).json({
      error: message,
      trace: {
        endpoint: '/api/live-token',
        label: 'Live Voice token creation failed',
        model: LIVE_MODEL_NAME,
        status: 'error',
        httpStatus: status,
        durationMs,
        errorMessage: message,
        rawJson: { model: LIVE_MODEL_NAME, error: message },
      },
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AyurNutrient AI server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

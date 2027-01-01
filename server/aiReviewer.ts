import { GoogleGenAI } from '@google/genai';

export const AI_REVIEW_MODEL = 'gemini-3.5-flash-lite';

export type AiCriterionVerdictType =
  | 'likely-supports'
  | 'likely-issue'
  | 'likely-na'
  | 'needs-human';

export type AiChecklistVerdictType = 'pass' | 'fail' | 'na' | 'needs-human';

export type AiConfidence = 'high' | 'medium' | 'low';

export interface AiCriterionVerdict {
  id: string;
  verdict: AiCriterionVerdictType;
  confidence: AiConfidence;
  rationale: string;
}

export interface AiChecklistVerdict {
  id: string;
  verdict: AiChecklistVerdictType;
  confidence: AiConfidence;
  rationale: string;
}

export interface AiReviewRequestPayload {
  targetLabel: string;
  targetUrl: string;
  lang: string | null;
  title: string;
  headings: Array<{ level: number; text: string; isEmpty: boolean; isSkippedLevel: boolean }>;
  landmarks: Array<{ role: string; tagName: string; label: string }>;
  images: Array<{ src: string; alt: string | null; isDecorative: boolean; issue: string | null }>;
  formControls: Array<{
    tagName: string;
    type: string;
    label: string;
    required: boolean;
    autocomplete: string | null;
    issue: string | null;
  }>;
  links: Array<{ text: string; href: string; opensNewTab: boolean; issue: string | null }>;
  ariaSnapshot?: string;
  tabStopCount: number;
  findings: Array<{ wcagCriterion: string | null; severity: string; title: string; selector: string }>;
  pendingCriteria: Array<{ id: string; level: 'A' | 'AA'; title: string; description: string }>;
  pendingChecklist: Array<{ id: string; theme: string; title: string; wcag: string[] }>;
}

export interface AiReviewResponse {
  model: string;
  evaluatedAt: string;
  criteriaVerdicts: AiCriterionVerdict[];
  checklistVerdicts: AiChecklistVerdict[];
  summary: string;
}

export class AiReviewError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function isAiReviewConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AiReviewError(
      'GEMINI_API_KEY is not configured yet. Add it in Settings > Secrets to enable Gemini semantic pre-evaluation.',
      503
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });
}

function buildCompactEvidenceDigest(payload: AiReviewRequestPayload): string {
  const lines: string[] = [];
  lines.push(`Page: ${payload.targetLabel} (${payload.targetUrl})`);
  lines.push(`HTML title: "${payload.title || '(empty)'}" | lang: "${payload.lang || '(missing)'}"`);
  lines.push(`Tab stops observed: ${payload.tabStopCount}`);

  if (payload.landmarks.length > 0) {
    lines.push(
      `Landmarks (${payload.landmarks.length}): ${payload.landmarks
        .slice(0, 12)
        .map((l) => `${l.role}${l.label ? `("${l.label}")` : ''}`)
        .join(', ')}`
    );
  } else {
    lines.push('Landmarks: none detected');
  }

  if (payload.headings.length > 0) {
    lines.push(
      `Headings (${payload.headings.length}): ${payload.headings
        .slice(0, 20)
        .map(
          (h) =>
            `h${h.level}:"${h.text.slice(0, 60)}"${h.isEmpty ? '[empty]' : ''}${h.isSkippedLevel ? '[skip]' : ''}`
        )
        .join(' | ')}`
    );
  }

  if (payload.images.length > 0) {
    lines.push(
      `Images (${payload.images.length}): ${payload.images
        .slice(0, 20)
        .map((i) => `alt=${i.alt === null ? 'MISSING' : `"${i.alt.slice(0, 50)}"`}${i.isDecorative ? '[deco]' : ''}`)
        .join(' | ')}`
    );
  }

  if (payload.formControls.length > 0) {
    lines.push(
      `Form controls (${payload.formControls.length}): ${payload.formControls
        .slice(0, 20)
        .map(
          (c) =>
            `${c.tagName}[type=${c.type}] label="${c.label.slice(0, 40)}" req=${c.required}${c.autocomplete ? ` ac=${c.autocomplete}` : ''}`
        )
        .join(' | ')}`
    );
  } else {
    lines.push('Form controls: none');
  }

  if (payload.links.length > 0) {
    lines.push(
      `Links (${payload.links.length}): ${payload.links
        .slice(0, 25)
        .map((l) => `"${l.text.slice(0, 40)}"->${l.href.slice(0, 35)}${l.opensNewTab ? '[newtab]' : ''}`)
        .join(' | ')}`
    );
  }

  if (payload.findings.length > 0) {
    lines.push(
      `Open automated findings (${payload.findings.length}): ${payload.findings
        .slice(0, 25)
        .map((f) => `[${f.wcagCriterion || 'BP'}|${f.severity}] ${f.title} (${f.selector})`)
        .join(' | ')}`
    );
  }

  if (payload.ariaSnapshot && payload.ariaSnapshot.trim()) {
    lines.push('');
    lines.push('ARIA Snapshot (truncated):');
    lines.push(payload.ariaSnapshot.slice(0, 6000));
  }

  return lines.join('\n');
}

function normalizeUpstreamError(err: unknown): AiReviewError {
  if (err instanceof AiReviewError) return err;
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|\b403\b|\b401\b/i.test(raw)) {
    return new AiReviewError(
      'Gemini API rejected the key. Please verify GEMINI_API_KEY in Settings > Secrets.',
      403
    );
  }
  if (/RESOURCE_EXHAUSTED|\b429\b/i.test(raw)) {
    return new AiReviewError(
      'Gemini API rate limit or quota reached (429). Please try again shortly or check your plan in Settings > Secrets.',
      429
    );
  }
  return new AiReviewError(`Gemini semantic review failed: ${raw.slice(0, 240)}`, 502);
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'One concise sentence summarizing the semantic evaluation.'
    },
    criteriaVerdicts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          verdict: {
            type: 'string',
            enum: ['likely-supports', 'likely-issue', 'likely-na', 'needs-human']
          },
          confidence: {
            type: 'string',
            enum: ['high', 'medium', 'low']
          },
          rationale: {
            type: 'string',
            description: 'One short evidence-based sentence (max 140 chars).'
          }
        },
        required: ['id', 'verdict', 'confidence', 'rationale']
      }
    },
    checklistVerdicts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          verdict: {
            type: 'string',
            enum: ['pass', 'fail', 'na', 'needs-human']
          },
          confidence: {
            type: 'string',
            enum: ['high', 'medium', 'low']
          },
          rationale: {
            type: 'string',
            description: 'One short evidence-based sentence (max 140 chars).'
          }
        },
        required: ['id', 'verdict', 'confidence', 'rationale']
      }
    }
  },
  required: ['summary', 'criteriaVerdicts', 'checklistVerdicts']
};

export async function runAiSemanticReview(
  payload: AiReviewRequestPayload
): Promise<AiReviewResponse> {
  const ai = getAiClient();
  const evidence = buildCompactEvidenceDigest(payload);

  const pendingCriteriaList = payload.pendingCriteria
    .slice(0, 40)
    .map((c) => `- ${c.id} (Level ${c.level}) ${c.title}: ${c.description}`)
    .join('\n');

  const pendingChecklistList = payload.pendingChecklist
    .slice(0, 45)
    .map((i) => `- ${i.id} [${i.theme}${i.wcag.length ? ` | ${i.wcag.join(',')}` : ''}]: ${i.title}`)
    .join('\n');

  const systemInstruction = [
    'You are a careful WCAG 2.2 AA accessibility pre-evaluator assisting a human auditor.',
    'Use ONLY the provided DOM/ARIA evidence digest. Never invent facts not visible in the digest.',
    'Be strictly honest: for checks requiring live screen-reader speech, visual color perception, real motion/timing testing, pointer/drag testing, or multi-page journeys that cannot be proven from the snapshot, return "needs-human" with confidence "low" or "medium".',
    'Only return "likely-supports"/"pass" or "likely-na"/"na" with "high" confidence when the digest clearly supports it (e.g., descriptive heading/link/title semantics, clear foreign-language absence in visible text, no forms/media/tables/downloads when checking checklist items).',
    'Keep every rationale to one concise plain-English sentence referencing specific evidence (max 140 characters).'
  ].join(' ');

  const prompt = [
    'EVIDENCE DIGEST:',
    evidence,
    '',
    `PENDING WCAG 2.2 AA CRITERIA TO PRE-EVALUATE (${payload.pendingCriteria.length}):`,
    pendingCriteriaList || '(none)',
    '',
    `PENDING CONFORMITY CHECKLIST ITEMS TO PRE-EVALUATE (${payload.pendingChecklist.length}):`,
    pendingChecklistList || '(none)',
    '',
    'Return one entry for every listed pending WCAG criterion ID in criteriaVerdicts and every listed pending checklist ID in checklistVerdicts.'
  ].join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: AI_REVIEW_MODEL,
      system_instruction: systemInstruction,
      input: prompt,
      store: false,
      generation_config: {
        thinking_level: 'minimal'
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: RESPONSE_SCHEMA
      }
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new AiReviewError('Gemini returned an empty response. Please try again.', 502);
    }

    let parsed: {
      summary?: string;
      criteriaVerdicts?: AiCriterionVerdict[];
      checklistVerdicts?: AiChecklistVerdict[];
    };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new AiReviewError('Gemini returned malformed JSON. Please retry the semantic review.', 502);
    }

    const allowedCriterionIds = new Set(payload.pendingCriteria.map((c) => c.id));
    const allowedChecklistIds = new Set(payload.pendingChecklist.map((i) => i.id));

    const validCriterionVerdicts = new Set<AiCriterionVerdictType>([
      'likely-supports',
      'likely-issue',
      'likely-na',
      'needs-human'
    ]);
    const validChecklistVerdicts = new Set<AiChecklistVerdictType>([
      'pass',
      'fail',
      'na',
      'needs-human'
    ]);
    const validConfidence = new Set<AiConfidence>(['high', 'medium', 'low']);

    const criteriaVerdicts: AiCriterionVerdict[] = Array.isArray(parsed.criteriaVerdicts)
      ? parsed.criteriaVerdicts
          .filter(
            (v) =>
              v &&
              typeof v.id === 'string' &&
              allowedCriterionIds.has(v.id) &&
              validCriterionVerdicts.has(v.verdict) &&
              validConfidence.has(v.confidence)
          )
          .map((v) => ({
            id: v.id,
            verdict: v.verdict,
            confidence: v.confidence,
            rationale: String(v.rationale || '').slice(0, 220)
          }))
      : [];

    const checklistVerdicts: AiChecklistVerdict[] = Array.isArray(parsed.checklistVerdicts)
      ? parsed.checklistVerdicts
          .filter(
            (v) =>
              v &&
              typeof v.id === 'string' &&
              allowedChecklistIds.has(v.id) &&
              validChecklistVerdicts.has(v.verdict) &&
              validConfidence.has(v.confidence)
          )
          .map((v) => ({
            id: v.id,
            verdict: v.verdict,
            confidence: v.confidence,
            rationale: String(v.rationale || '').slice(0, 220)
          }))
      : [];

    return {
      model: AI_REVIEW_MODEL,
      evaluatedAt: new Date().toISOString(),
      criteriaVerdicts,
      checklistVerdicts,
      summary: String(parsed.summary || 'Gemini semantic pre-evaluation completed.').slice(0, 280)
    };
  } catch (err) {
    throw normalizeUpstreamError(err);
  }
}

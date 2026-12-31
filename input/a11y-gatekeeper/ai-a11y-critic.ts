import { DefaultAzureCredential, getBearerTokenProvider } from '@azure/identity';
import fs from 'node:fs';
import path from 'node:path';
import { AzureOpenAI } from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import type { EarlGraphDocument, RouteAssessmentInstances } from '../tests/a11y/types';

const INSTANCES_PATH = process.env.A11Y_INSTANCES_PATH || 'reports/a11y-assessment-instances.json';
const EARL_PATH = process.env.A11Y_EARL_PATH || 'reports/a11y-earl-results.json';
const VPAT_PATH = process.env.A11Y_VPAT_PATH || 'reports/a11y-acr-vpat25-int.md';
const STATIC_ASSET_DIR = process.env.A11Y_STATIC_DIR || 'dist';

const AZURE_OPENAI_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT;
const AZURE_OPENAI_DEPLOYMENT = process.env.AZURE_OPENAI_DEPLOYMENT || 'gpt-4o';
const AZURE_OPENAI_API_VERSION = process.env.AZURE_OPENAI_API_VERSION || '2025-03-01-preview';
const AZURE_OPENAI_API_KEY = process.env.AZURE_OPENAI_API_KEY;

/**
 * Strict JSON-Schema output structure enforced by Azure OpenAI Structured Outputs.
 * All object fields are required to satisfy strict: true schema constraints.
 */
const SemanticReviewItemSchema = z.object({
  category: z.enum(['image-alt-text', 'ambiguous-link-label', 'form-error-clarity']),
  wcagCriterion: z.enum(['1.1.1', '2.4.4', '3.3.1', '3.3.2', '3.3.3']),
  verdict: z.enum(['PASS', 'POTENTIAL_DEFECT', 'NEEDS_HUMAN_REVIEW']),
  route: z.string(),
  selector: z.string(),
  elementSummary: z.string(),
  reasoning: z.string(),
  suggestedFix: z.string(),
});

const SemanticAssessmentResponseSchema = z.object({
  overallSummary: z.string(),
  reviews: z.array(SemanticReviewItemSchema),
});

type SemanticReviewItem = z.infer<typeof SemanticReviewItemSchema>;
type SemanticAssessmentResponse = z.infer<typeof SemanticAssessmentResponseSchema>;

function createAzureOpenAIClient(): AzureOpenAI {
  if (!AZURE_OPENAI_ENDPOINT) {
    throw new Error('Missing AZURE_OPENAI_ENDPOINT environment variable.');
  }

  // Prefer keyless Microsoft Entra ID authentication; fall back to API key for local testing
  if (AZURE_OPENAI_API_KEY) {
    return new AzureOpenAI({
      endpoint: AZURE_OPENAI_ENDPOINT,
      apiKey: AZURE_OPENAI_API_KEY,
      deployment: AZURE_OPENAI_DEPLOYMENT,
      apiVersion: AZURE_OPENAI_API_VERSION,
    });
  }

  const credential = new DefaultAzureCredential();
  const azureADTokenProvider = getBearerTokenProvider(
    credential,
    'https://cognitiveservices.azure.com/.default'
  );

  return new AzureOpenAI({
    endpoint: AZURE_OPENAI_ENDPOINT,
    azureADTokenProvider,
    deployment: AZURE_OPENAI_DEPLOYMENT,
    apiVersion: AZURE_OPENAI_API_VERSION,
  });
}

/**
 * Extracts link instances from Playwright's tabStops and ariaSnapshot so 2.4.4
 * can be evaluated in surrounding landmark/heading context.
 */
function extractLinkCandidates(instance: RouteAssessmentInstances) {
  const tabStopLinks = instance.tabStops
    .filter((stop) => stop.tagName === 'a' || stop.role === 'link')
    .map((stop) => ({
      selector: stop.selector,
      accessibleName: stop.accessibleName,
      step: stop.step,
    }));

  const ariaLinkLines = instance.ariaSnapshot
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- link '));

  return { tabStopLinks, ariaLinkLines };
}

/**
 * Resolves local static image assets (PNG/JPEG/WebP) as base64 data URLs
 * so vision-capable deployments (e.g., gpt-4o) can visually inspect alt text accuracy.
 */
function tryLoadLocalImageDataUrl(src: string | null): string | null {
  if (!src || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('data:')) {
    return null;
  }

  const cleanRelPath = src.split('?')[0].replace(/^\/+/, '');
  const candidatePaths = [
    path.join(STATIC_ASSET_DIR, cleanRelPath),
    path.join('public', cleanRelPath),
  ];

  const mimeByExt: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
  };

  for (const filePath of candidatePaths) {
    if (!fs.existsSync(filePath)) continue;
    const ext = path.extname(filePath).toLowerCase();
    const mime = mimeByExt[ext];
    if (!mime) continue;

    const stats = fs.statSync(filePath);
    // Cap inline image payload at 1.5 MB per image
    if (stats.size > 1_500_000) continue;

    const base64 = fs.readFileSync(filePath).toString('base64');
    return `data:${mime};base64,${base64}`;
  }

  return null;
}

async function evaluateRouteInstances(
  client: AzureOpenAI,
  instance: RouteAssessmentInstances
): Promise<SemanticAssessmentResponse> {
  const nonDecorativeImages = instance.images.filter((img) => !img.isDecorative);
  const links = extractLinkCandidates(instance);
  const interactiveFields = instance.formFields;

  // Skip LLM call if the route contains no images, links, or form controls
  if (
    nonDecorativeImages.length === 0 &&
    links.tabStopLinks.length === 0 &&
    links.ariaLinkLines.length === 0 &&
    interactiveFields.length === 0
  ) {
    return {
      overallSummary: `No images, links, or form controls found on ${instance.route}.`,
      reviews: [],
    };
  }

  const userContentParts: Array<
    | { type: 'text'; text: string }
    | { type: 'image_url'; image_url: { url: string; detail: 'low' | 'high' } }
  > = [
    {
      type: 'text',
      text: JSON.stringify(
        {
          route: instance.route,
          url: instance.url,
          pageTitle: instance.title,
          headings: instance.headings,
          landmarks: instance.landmarks,
          ariaSnapshotExcerpt: instance.ariaSnapshot.slice(0, 8000),
          imagesToEvaluate: nonDecorativeImages,
          linksToEvaluate: links,
          formFieldsToEvaluate: interactiveFields,
        },
        null,
        2
      ),
    },
  ];

  // Attach up to 5 local images for multimodal visual verification of alt text
  let attachedImages = 0;
  for (const img of nonDecorativeImages) {
    if (attachedImages >= 5) break;
    const dataUrl = tryLoadLocalImageDataUrl(img.src);
    if (dataUrl) {
      userContentParts.push({
        type: 'text',
        text: `Visual reference for image selector "${img.selector}" (alt="${img.altAttribute ?? ''}", computedName="${img.computedAccessibleName}"):`,
      });
      userContentParts.push({
        type: 'image_url',
        image_url: { url: dataUrl, detail: 'low' },
      });
      attachedImages++;
    }
  }

  const completion = await client.chat.completions.parse({
    model: AZURE_OPENAI_DEPLOYMENT,
    temperature: 0.1,
    messages: [
      {
        role: 'system',
        content: [
          'You are an enterprise WCAG 2.2 Level AA Accessibility Specialist performing a semantic pre-assessment on extracted Microsoft Accessibility Insights instance tables.',
          'Evaluate ONLY the three requested categories:',
          '1. image-alt-text (WCAG 1.1.1): Check if non-decorative images have concise, meaningful alt text matching their functional purpose (flag generic filenames like "image1.png", keyword stuffing, or missing context).',
          '2. ambiguous-link-label (WCAG 2.4.4): Check if links use vague labels ("Learn more", "Click here", "Read more", "Details", bare URLs) without disambiguating context in their ariaSnapshot container or duplicate link names pointing to different destinations.',
          '3. form-error-clarity (WCAG 3.3.1, 3.3.2, 3.3.3): Check if form controls—especially invalid or required fields—have clear labels/instructions and actionable error messages explaining how to correct invalid input.',
          'Rules:',
          '- Return PASS when an element clearly satisfies the criterion.',
          '- Return POTENTIAL_DEFECT when there is a concrete semantic defect (e.g., "Read more" with no contextual topic, filename as alt text, vague "Invalid input" error without guidance).',
          '- Return NEEDS_HUMAN_REVIEW when visual or business intent cannot be confirmed from the DOM/AOM snapshot alone.',
          '- Keep reasoning and suggestedFix concise, actionable, and grounded in WCAG 2.2 AA.',
        ].join('\n'),
      },
      {
        role: 'user',
        content: userContentParts,
      },
    ],
    response_format: zodResponseFormat(SemanticAssessmentResponseSchema, 'wcag22_semantic_review'),
  });

  const parsed = completion.choices[0]?.message?.parsed;
  if (!parsed) {
    throw new Error(`Azure OpenAI returned an empty or unparsable structured output for route ${instance.route}.`);
  }

  return parsed;
}

/**
 * Appends AI-assisted review notes into reports/a11y-earl-results.json while preserving
 * earl:cantTell outcomes for human sign-off governance.
 */
function appendNotesToEarlReport(earlPath: string, allReviews: SemanticReviewItem[], routeSummaries: string[]) {
  if (!fs.existsSync(earlPath)) {
    console.warn(`WARNING: ${earlPath} not found; skipping EARL enrichment.`);
    return;
  }

  const earlDoc = JSON.parse(fs.readFileSync(earlPath, 'utf8')) as EarlGraphDocument & {
    aiAssistedAssessment?: Record<string, unknown>;
    '@graph': Array<
      EarlGraphDocument['@graph'][number] & {
        aiAssistedNotes?: SemanticReviewItem[];
      }
    >;
  };

  earlDoc.aiAssistedAssessment = {
    assertedBy: `AzureOpenAI-Semantic-Critic (${AZURE_OPENAI_DEPLOYMENT})`,
    timestamp: new Date().toISOString(),
    governancePolicy:
      'AI-assisted semantic pre-assessment notes supplement automated checks and do not replace mandatory human assistive-technology sign-off.',
    summary: {
      totalEvaluated: allReviews.length,
      passed: allReviews.filter((r) => r.verdict === 'PASS').length,
      potentialDefects: allReviews.filter((r) => r.verdict === 'POTENTIAL_DEFECT').length,
      needsHumanReview: allReviews.filter((r) => r.verdict === 'NEEDS_HUMAN_REVIEW').length,
    },
    routeSummaries,
  };

  for (const assertion of earlDoc['@graph']) {
    const sc = assertion.criterion.replace(/^WCAG-/, '');
    const matchingReviews = allReviews.filter((r) => r.wcagCriterion === sc);
    if (matchingReviews.length > 0) {
      assertion.aiAssistedNotes = matchingReviews;
    }
  }

  fs.writeFileSync(earlPath, JSON.stringify(earlDoc, null, 2), 'utf8');
  console.log(`Updated ${earlPath} with ${allReviews.length} AI-assisted review note(s).`);
}

function escapeMarkdownCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n+/g, '<br>');
}

/**
 * Appends AI-assisted review remarks to matching VPAT 2.5Rev INT rows and
 * writes a structured Appendix section idempotently.
 */
function appendNotesToVpatReport(vpatPath: string, allReviews: SemanticReviewItem[], routeSummaries: string[]) {
  if (!fs.existsSync(vpatPath)) {
    console.warn(`WARNING: ${vpatPath} not found; skipping VPAT enrichment.`);
    return;
  }

  let markdown = fs.readFileSync(vpatPath, 'utf8');

  // Remove any previously appended AI Critic Appendix so re-runs stay idempotent
  const appendixStart = '<!-- AI-CRITIC-APPENDIX-START -->';
  const appendixEnd = '<!-- AI-CRITIC-APPENDIX-END -->';
  const startIdx = markdown.indexOf(appendixStart);
  const endIdx = markdown.indexOf(appendixEnd);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    markdown = markdown.slice(0, startIdx).trimEnd() + '\n';
  }

  // Enrich matching WCAG table rows in Remarks column without altering Conformance Level
  const targetCriteria = ['1.1.1', '2.4.4', '3.3.1', '3.3.2', '3.3.3'] as const;
  for (const sc of targetCriteria) {
    const scReviews = allReviews.filter((r) => r.wcagCriterion === sc);
    if (scReviews.length === 0) continue;

    const defects = scReviews.filter((r) => r.verdict === 'POTENTIAL_DEFECT').length;
    const human = scReviews.filter((r) => r.verdict === 'NEEDS_HUMAN_REVIEW').length;
    const passed = scReviews.filter((r) => r.verdict === 'PASS').length;

    const aiInlineNote = escapeMarkdownCell(
      ` [AI-Assisted Pre-Assessment (${AZURE_OPENAI_DEPLOYMENT}): ${passed} passed, ${defects} potential defect(s), ${human} flagged for human review — see AI Appendix.]`
    );

    const rowRegex = new RegExp(`^(\\|\\s*\\[${sc.replace(/\./g, '\\.')}\\s+[^|]+\\|\\s*\\*\\*[^|]+\\*\\*\\|\\s*)([^|]*)(\\|)$`, 'm');
    markdown = markdown.replace(rowRegex, (_match, prefix, existingRemarks, suffix) => {
      const cleanedRemarks = existingRemarks.replace(/\s*\[AI-Assisted Pre-Assessment[^\]]+\]/g, '').trim();
      return `${prefix}${cleanedRemarks}${aiInlineNote} ${suffix}`;
    });
  }

  const flaggedItems = allReviews.filter((r) => r.verdict !== 'PASS');

  const appendixLines = [
    '',
    appendixStart,
    '## Appendix: AI-Assisted Semantic & Multimodal Pre-Assessment Notes',
    '',
    `- **Evaluator:** Azure OpenAI (\`${AZURE_OPENAI_DEPLOYMENT}\`)`,
    `- **Scope:** Image Alt Text (\`1.1.1\`), Link Purpose in Context (\`2.4.4\`), and Form Error Clarity (\`3.3.1\` / \`3.3.2\` / \`3.3.3\`)`,
    `- **Governance Note:** Findings below are advisory AI pre-assessments intended to accelerate manual WCAG 2.2 AA review. Conformance levels above remain \`Not Evaluated\` until signed off by a human specialist.`,
    '',
    '### Route Summaries',
    '',
    ...routeSummaries.map((s) => `- ${s}`),
    '',
    '### Flagged Items Requiring Attention or Human Verification',
    '',
  ];

  if (flaggedItems.length === 0) {
    appendixLines.push('- All evaluated images, link labels, and form error messages passed AI semantic pre-assessment.');
  } else {
    appendixLines.push('| WCAG SC | Verdict | Route & Selector | Element | Finding & Suggested Fix |');
    appendixLines.push('| :--- | :--- | :--- | :--- | :--- |');
    for (const item of flaggedItems) {
      const loc = escapeMarkdownCell(`\`${item.route}\`<br>\`${item.selector}\``);
      const elem = escapeMarkdownCell(item.elementSummary);
      const detail = escapeMarkdownCell(`${item.reasoning} **Suggestion:** ${item.suggestedFix}`);
      appendixLines.push(`| **${item.wcagCriterion}** | \`${item.verdict}\` | ${loc} | ${elem} | ${detail} |`);
    }
  }

  appendixLines.push('');
  appendixLines.push(appendixEnd);
  appendixLines.push('');

  fs.writeFileSync(vpatPath, markdown.trimEnd() + '\n' + appendixLines.join('\n'), 'utf8');
  console.log(`Appended AI-assisted review appendix to ${vpatPath}.`);
}

async function main() {
  if (!fs.existsSync(INSTANCES_PATH)) {
    console.error(`ERROR: Assessment instances file not found at ${INSTANCES_PATH}.`);
    process.exit(1);
  }

  const instances = JSON.parse(fs.readFileSync(INSTANCES_PATH, 'utf8')) as RouteAssessmentInstances[];
  const client = createAzureOpenAIClient();

  const allReviews: SemanticReviewItem[] = [];
  const routeSummaries: string[] = [];

  for (const instance of instances) {
    console.log(`Running Azure OpenAI semantic accessibility review for route: ${instance.route}...`);
    const result = await evaluateRouteInstances(client, instance);
    routeSummaries.push(`**${instance.route}:** ${result.overallSummary}`);
    allReviews.push(...result.reviews);
  }

  appendNotesToEarlReport(EARL_PATH, allReviews, routeSummaries);
  appendNotesToVpatReport(VPAT_PATH, allReviews, routeSummaries);
}

main().catch((err) => {
  console.error('Azure OpenAI semantic critic failed:', err);
  process.exit(1);
});
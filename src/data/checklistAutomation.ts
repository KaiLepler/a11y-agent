export type ChecklistAutomationTier = 'playwright' | 'hybrid' | 'human-or-ai';

export interface ChecklistAutomationMeta {
  tier: ChecklistAutomationTier;
  reason: string;
}

const DEFAULT_META: ChecklistAutomationMeta = {
  tier: 'human-or-ai',
  reason: 'Requires qualitative human judgment or assistive-technology review.'
};

/**
 * Maps the 75 checklist items in conformityChecklist.json to honest automation tiers:
 * - "playwright": Deterministically checked in real headless Chromium (DOM, CSS, keyboard, layout, axe-core).
 * - "hybrid": Playwright checks structural/attribute presence; human or multimodal AI confirms meaning/quality.
 * - "human-or-ai": Qualitative wording, media accuracy, real screen-reader timing, or multi-page/business logic.
 */
export const CHECKLIST_AUTOMATION_MAP: Record<string, ChecklistAutomationMeta> = {
  // --- Form ---
  'testID-001': { tier: 'playwright', reason: 'Playwright checks every visible input has an associated label.' },
  'testID-002': { tier: 'human-or-ai', reason: 'Relevance of label wording requires semantic judgment.' },
  'testID-003': { tier: 'hybrid', reason: 'Playwright checks fieldset/legend grouping; human confirms logical grouping.' },
  'testID-004': { tier: 'hybrid', reason: 'Playwright checks required/aria-required attributes; human confirms visual indicator.' },
  'testID-005': { tier: 'human-or-ai', reason: 'Whether expected input format instructions are clear requires judgment.' },
  'testID-006': { tier: 'hybrid', reason: 'Playwright detects aria-invalid/error links; human triggers real form errors.' },
  'testID-007': { tier: 'human-or-ai', reason: 'Whether error wording is explicit and helpful requires semantic judgment.' },
  'testID-008': { tier: 'human-or-ai', reason: 'Quality of error correction suggestions requires semantic judgment.' },
  'testID-009': { tier: 'human-or-ai', reason: 'Confirm/reverse flow for legal or financial submissions requires flow review.' },
  'testID-012': { tier: 'playwright', reason: 'Playwright checks autocomplete tokens on personal data inputs.' },
  'testID-067': { tier: 'playwright', reason: 'Playwright checks accessible name on every form control via axe-core.' },

  // --- Textual Content ---
  'testID-010': { tier: 'playwright', reason: 'Playwright checks heading hierarchy and skipped heading levels.' },
  'testID-017': { tier: 'hybrid', reason: 'Playwright verifies non-empty <title>; human confirms title describes the page.' },
  'testID-021': { tier: 'playwright', reason: 'Playwright verifies valid HTML lang attribute on root element.' },
  'testID-022': { tier: 'human-or-ai', reason: 'Detecting foreign-language phrases inside content needs semantic review.' },
  'testID-023': { tier: 'playwright', reason: 'Playwright checks data table <th>/scope/caption markup via axe-core.' },
  'testID-064': { tier: 'playwright', reason: 'Checks landmark/duplicate-ID structural validity (4.1.1 obsolete in WCAG 2.2).' },
  'testID-068': { tier: 'playwright', reason: 'Playwright verifies semantic HTML landmarks (<main>, <nav>, <header>, <footer>).' },
  'testID-083': { tier: 'human-or-ai', reason: 'Whether heading text accurately summarizes each section needs judgment.' },
  'testID-084': { tier: 'playwright', reason: 'Playwright checks headings are present to organize page content.' },

  // --- Non-text Content ---
  'testID-013': { tier: 'hybrid', reason: 'Playwright verifies alt attribute exists; human/vision AI checks alt quality.' },
  'testID-014': { tier: 'human-or-ai', reason: 'Detecting CAPTCHA images and alternative quality requires visual/semantic review.' },
  'testID-015': { tier: 'human-or-ai', reason: 'Verifying accessible CAPTCHA alternatives requires flow testing.' },
  'testID-016': { tier: 'human-or-ai', reason: 'Cryptic ASCII art or emoticon alternatives require semantic review.' },
  'testID-062': { tier: 'human-or-ai', reason: 'Identifying rasterized images of text requires visual/OCR review.' },
  'testID-065': { tier: 'playwright', reason: 'Playwright verifies every <iframe> has a non-empty title attribute.' },

  // --- Colors and contrasts ---
  'testID-024': { tier: 'playwright', reason: 'Playwright + axe-core measures rendered text-to-background contrast ratios.' },
  'testID-025': { tier: 'playwright', reason: 'Playwright checks CSS color / background-color / background-image declarations.' },
  'testID-026': { tier: 'hybrid', reason: 'Playwright checks rendered focus/control contrast hints; human confirms complex graphics.' },
  'testID-027': { tier: 'human-or-ai', reason: 'Confirming information is not conveyed by color alone needs visual judgment.' },
  'testID-051': { tier: 'human-or-ai', reason: 'Checking instructions for shape/size/position references needs semantic review.' },

  // --- Common navigation ---
  'testID-011': { tier: 'playwright', reason: 'Playwright compares visible button/link text against computed accessible name (2.5.3).' },
  'testID-028': { tier: 'hybrid', reason: 'Playwright flags empty/generic link text; human judges clarity in context.' },
  'testID-029': { tier: 'playwright', reason: 'Playwright checks skip link and in-page landmark navigation.' },
  'testID-030': { tier: 'human-or-ai', reason: 'Hover/focus tooltip Escape dismissibility and persistence need interactive review.' },
  'testID-031': { tier: 'human-or-ai', reason: 'Session or content time-limit controls require app flow review.' },
  'testID-032': { tier: 'human-or-ai', reason: 'Unexpected context changes on focus need interactive verification.' },
  'testID-033': { tier: 'human-or-ai', reason: 'Checking at least two site navigation methods requires multi-page review.' },
  'testID-034': { tier: 'hybrid', reason: 'Playwright detects live-region markup; real screen reader confirms announcements.' },
  'testID-035': { tier: 'human-or-ai', reason: 'Pause/stop/hide controls on >5s moving content require visual/temporal review.' },
  'testID-036': { tier: 'human-or-ai', reason: 'Flashing >3/sec threshold check requires visual/video analysis.' },
  'testID-061': { tier: 'human-or-ai', reason: 'Unexpected context changes on input selection need interactive review.' },
  'testID-069': { tier: 'human-or-ai', reason: 'Whether button wording is relevant to its action needs semantic judgment.' },
  'testID-070': { tier: 'hybrid', reason: 'Playwright flags duplicate/generic link labels; human confirms out-of-context clarity.' },
  'testID-071': { tier: 'hybrid', reason: 'Playwright flags document download links missing file type; human/AI judges clarity.' },
  'testID-072': { tier: 'playwright', reason: 'Playwright checks target="_blank" links notify users of opening in a new tab/window.' },
  'testID-073': { tier: 'playwright', reason: 'Playwright verifies consistent global landmarks (<header>, <nav>, <main>, <footer>).' },
  'testID-074': { tier: 'playwright', reason: 'Playwright checks skip link exists and receives focus on first Tab press.' },
  'testID-075': { tier: 'human-or-ai', reason: 'Breadcrumbs / current-location indicators across site need multi-page review.' },

  // --- Keyboard navigation ---
  'testID-037': { tier: 'playwright', reason: 'Playwright flags clickable non-interactive elements lacking role/tabindex.' },
  'testID-038': { tier: 'playwright', reason: 'Playwright walks Tab stops to detect focus traps.' },
  'testID-039': { tier: 'human-or-ai', reason: 'Single-key shortcut conflict/disable behavior requires interactive review.' },
  'testID-040': { tier: 'human-or-ai', reason: 'Logical visual reading order of Tab stops requires human/vision judgment.' },
  'testID-041': { tier: 'playwright', reason: 'Playwright checks computed focus indicator on every visited Tab stop.' },

  // --- Layout ---
  'testID-042': { tier: 'playwright', reason: 'Playwright checks 640px CSS viewport width (200% zoom equivalent).' },
  'testID-043': { tier: 'playwright', reason: 'Playwright checks 320×568 CSS viewport for horizontal overflow.' },
  'testID-044': { tier: 'playwright', reason: 'Playwright injects W3C text spacing overrides and checks clipping.' },
  'testID-045': { tier: 'human-or-ai', reason: 'Relative navigation order consistency requires multi-page comparison.' },
  'testID-046': { tier: 'human-or-ai', reason: 'Consistent labeling across pages requires multi-page comparison.' },
  'testID-058': { tier: 'hybrid', reason: 'Playwright checks DOM reading content remains present; human judges clarity without CSS.' },
  'testID-059': { tier: 'human-or-ai', reason: 'Whether visual vs DOM reading-order shifts are communicated needs judgment.' },
  'testID-060': { tier: 'hybrid', reason: 'Playwright checks informative text is in DOM (not only CSS pseudo-elements).' },
  'testID-076': { tier: 'playwright', reason: 'Playwright measures interactive bounding boxes against minimum target size.' },

  // --- Touch and interactions ---
  'testID-047': { tier: 'human-or-ai', reason: 'Multipoint/path gesture single-pointer alternatives need interaction review.' },
  'testID-048': { tier: 'human-or-ai', reason: 'Pointer up-event cancellation behavior requires manual gesture testing.' },
  'testID-049': { tier: 'human-or-ai', reason: 'Device-motion alternatives need physical/mobile testing.' },
  'testID-050': { tier: 'playwright', reason: 'Playwright inspects CSS rules for forced orientation locks.' },

  // --- Multimedia ---
  'testID-052': { tier: 'human-or-ai', reason: 'Transcript presence and accuracy for audio-only media needs review.' },
  'testID-053': { tier: 'human-or-ai', reason: 'Alternative track/transcript for video-only media needs review.' },
  'testID-054': { tier: 'human-or-ai', reason: 'Caption accuracy and synchronization for video needs review.' },
  'testID-055': { tier: 'human-or-ai', reason: 'Audio description or media alternative completeness needs review.' },
  'testID-056': { tier: 'human-or-ai', reason: 'Live captions availability requires live session review.' },
  'testID-057': { tier: 'human-or-ai', reason: 'Audio description quality for prerecorded video needs review.' },
  'testID-063': { tier: 'playwright', reason: 'Playwright checks for autoplay <audio>/<video> lacking controls or muted.' },

  // --- Assistive technology ---
  'testID-066': { tier: 'playwright', reason: 'Playwright + axe-core checks ARIA roles, names, states, and widget compatibility.' }
};

export function getChecklistAutomationMeta(itemId: string): ChecklistAutomationMeta {
  return CHECKLIST_AUTOMATION_MAP[itemId] || DEFAULT_META;
}

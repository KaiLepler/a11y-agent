import type { KeyboardCheckItem, WcagCriterionSpec } from '../types/audit';

/**
 * Complete 55 WCAG 2.2 Level A & AA Success Criteria.
 * (4.1.1 Parsing was removed/obsoleted in WCAG 2.2.)
 */
export const WCAG_22_AA_CRITERIA: WcagCriterionSpec[] = [
  { id: '1.1.1', level: 'A', principle: 'Perceivable', title: 'Non-text Content', staticCheckable: true, description: 'Images, icons, and non-text elements have text alternatives that serve the equivalent purpose.' },
  { id: '1.2.1', level: 'A', principle: 'Perceivable', title: 'Audio-only and Video-only (Prerecorded)', staticCheckable: false, description: 'Prerecorded audio-only or video-only media provides an alternative such as a transcript.' },
  { id: '1.2.2', level: 'A', principle: 'Perceivable', title: 'Captions (Prerecorded)', staticCheckable: false, description: 'Accurate synchronized captions are provided for prerecorded audio content in video.' },
  { id: '1.2.3', level: 'A', principle: 'Perceivable', title: 'Audio Description or Media Alternative (Prerecorded)', staticCheckable: false, description: 'An alternative for time-based media or audio description is provided for video.' },
  { id: '1.2.4', level: 'AA', principle: 'Perceivable', title: 'Captions (Live)', staticCheckable: false, description: 'Captions are provided for all live audio content in synchronized media.' },
  { id: '1.2.5', level: 'AA', principle: 'Perceivable', title: 'Audio Description (Prerecorded)', staticCheckable: false, description: 'Audio description is provided for all prerecorded video content.' },
  { id: '1.3.1', level: 'A', principle: 'Perceivable', title: 'Info and Relationships', staticCheckable: true, description: 'Headings, landmarks, lists, tables, and form groupings use semantic HTML markup.' },
  { id: '1.3.2', level: 'A', principle: 'Perceivable', title: 'Meaningful Sequence', staticCheckable: false, description: 'DOM reading order matches the intended visual sequence for assistive technology.' },
  { id: '1.3.3', level: 'A', principle: 'Perceivable', title: 'Sensory Characteristics', staticCheckable: false, description: 'Instructions do not rely solely on shape, size, color, position, or sound.' },
  { id: '1.3.4', level: 'AA', principle: 'Perceivable', title: 'Orientation', staticCheckable: true, description: 'Content does not lock display orientation to portrait or landscape unless essential.' },
  { id: '1.3.5', level: 'AA', principle: 'Perceivable', title: 'Identify Input Purpose', staticCheckable: true, description: 'Personal data form fields include appropriate HTML autocomplete tokens.' },
  { id: '1.4.1', level: 'A', principle: 'Perceivable', title: 'Use of Color', staticCheckable: false, description: 'Color is never the only visual means of conveying information, status, or errors.' },
  { id: '1.4.2', level: 'A', principle: 'Perceivable', title: 'Audio Control', staticCheckable: true, description: 'Audio playing automatically for over 3 seconds can be paused, stopped, or muted.' },
  { id: '1.4.3', level: 'AA', principle: 'Perceivable', title: 'Contrast (Minimum)', staticCheckable: false, description: 'Normal text has at least 4.5:1 contrast; large text has at least 3:1 contrast.' },
  { id: '1.4.4', level: 'AA', principle: 'Perceivable', title: 'Resize Text', staticCheckable: true, description: 'Text can be zoomed to 200% without loss of content or functionality.' },
  { id: '1.4.5', level: 'AA', principle: 'Perceivable', title: 'Images of Text', staticCheckable: false, description: 'Text is rendered as real text rather than baked into raster images.' },
  { id: '1.4.10', level: 'AA', principle: 'Perceivable', title: 'Reflow', staticCheckable: false, description: 'Content reflows cleanly at 320px CSS viewport width without horizontal scrolling.' },
  { id: '1.4.11', level: 'AA', principle: 'Perceivable', title: 'Non-text Contrast', staticCheckable: false, description: 'UI controls, focus indicators, and meaningful graphics achieve 3:1 contrast.' },
  { id: '1.4.12', level: 'AA', principle: 'Perceivable', title: 'Text Spacing', staticCheckable: false, description: 'No text clips when users increase line height, word spacing, or letter spacing.' },
  { id: '1.4.13', level: 'AA', principle: 'Perceivable', title: 'Content on Hover or Focus', staticCheckable: false, description: 'Tooltips and popovers are dismissible via Escape, hoverable, and persistent.' },
  { id: '2.1.1', level: 'A', principle: 'Operable', title: 'Keyboard', staticCheckable: true, description: 'All interactive functionality operates via keyboard without requiring a mouse.' },
  { id: '2.1.2', level: 'A', principle: 'Operable', title: 'No Keyboard Trap', staticCheckable: false, description: 'Keyboard focus can move into and out of every component using standard keys.' },
  { id: '2.1.4', level: 'A', principle: 'Operable', title: 'Character Key Shortcuts', staticCheckable: false, description: 'Single-key shortcuts can be turned off, remapped, or are active only on focus.' },
  { id: '2.2.1', level: 'A', principle: 'Operable', title: 'Timing Adjustable', staticCheckable: false, description: 'Users can extend, turn off, or adjust session or content time limits.' },
  { id: '2.2.2', level: 'A', principle: 'Operable', title: 'Pause, Stop, Hide', staticCheckable: false, description: 'Auto-moving, blinking, or updating content over 5 seconds has user controls.' },
  { id: '2.3.1', level: 'A', principle: 'Operable', title: 'Three Flashes or Below Threshold', staticCheckable: false, description: 'No content flashes more than three times in any one-second period.' },
  { id: '2.4.1', level: 'A', principle: 'Operable', title: 'Bypass Blocks', staticCheckable: true, description: 'A skip link or equivalent landmark mechanism lets keyboard users bypass repeated nav.' },
  { id: '2.4.2', level: 'A', principle: 'Operable', title: 'Page Titled', staticCheckable: true, description: 'Every page has a descriptive, unique HTML title element.' },
  { id: '2.4.3', level: 'A', principle: 'Operable', title: 'Focus Order', staticCheckable: false, description: 'Keyboard focus moves in a logical sequence that preserves meaning and operability.' },
  { id: '2.4.4', level: 'A', principle: 'Operable', title: 'Link Purpose (In Context)', staticCheckable: true, description: 'Each link clearly communicates its destination or action from its label or context.' },
  { id: '2.4.5', level: 'AA', principle: 'Operable', title: 'Multiple Ways', staticCheckable: false, description: 'Users have more than one way to locate pages (e.g., nav menu, search, or sitemap).' },
  { id: '2.4.6', level: 'AA', principle: 'Operable', title: 'Headings and Labels', staticCheckable: true, description: 'Headings and form labels describe their topic or purpose clearly.' },
  { id: '2.4.7', level: 'AA', principle: 'Operable', title: 'Focus Visible', staticCheckable: false, description: 'Keyboard-focused controls display a clear, visible focus indicator.' },
  { id: '2.4.11', level: 'AA', principle: 'Operable', title: 'Focus Not Obscured (Minimum)', staticCheckable: false, wcag22New: true, description: 'When focused via keyboard, items are not completely hidden by sticky headers or banners.' },
  { id: '2.5.1', level: 'A', principle: 'Operable', title: 'Pointer Gestures', staticCheckable: false, description: 'Multi-point or path-based gestures have simple single-pointer alternatives.' },
  { id: '2.5.2', level: 'A', principle: 'Operable', title: 'Pointer Cancellation', staticCheckable: false, description: 'Single-pointer actions trigger on up-event or can be aborted or undone.' },
  { id: '2.5.3', level: 'A', principle: 'Operable', title: 'Label in Name', staticCheckable: false, description: 'Accessible names of controls include their visible text label.' },
  { id: '2.5.4', level: 'A', principle: 'Operable', title: 'Motion Actuation', staticCheckable: false, description: 'Device-motion actions can also be operated via standard UI controls.' },
  { id: '2.5.7', level: 'AA', principle: 'Operable', title: 'Dragging Movements', staticCheckable: false, wcag22New: true, description: 'Drag-and-drop interactions provide an equivalent single-pointer click alternative.' },
  { id: '2.5.8', level: 'AA', principle: 'Operable', title: 'Target Size (Minimum)', staticCheckable: false, wcag22New: true, description: 'Interactive pointer targets are at least 24x24 CSS px or have adequate spacing.' },
  { id: '3.1.1', level: 'A', principle: 'Understandable', title: 'Language of Page', staticCheckable: true, description: 'The root html element specifies a valid primary language code (lang).' },
  { id: '3.1.2', level: 'AA', principle: 'Understandable', title: 'Language of Parts', staticCheckable: false, description: 'Passages in a different language are tagged with a matching lang attribute.' },
  { id: '3.2.1', level: 'A', principle: 'Understandable', title: 'On Focus', staticCheckable: false, description: 'Receiving focus does not unexpectedly trigger navigation or major context changes.' },
  { id: '3.2.2', level: 'A', principle: 'Understandable', title: 'On Input', staticCheckable: false, description: 'Changing a form control value does not cause an unexpected context change.' },
  { id: '3.2.3', level: 'AA', principle: 'Understandable', title: 'Consistent Navigation', staticCheckable: false, description: 'Repeated navigation menus appear in the same relative order across pages.' },
  { id: '3.2.4', level: 'AA', principle: 'Understandable', title: 'Consistent Identification', staticCheckable: false, description: 'Components with the same function are labeled consistently across the site.' },
  { id: '3.2.6', level: 'A', principle: 'Understandable', title: 'Consistent Help', staticCheckable: false, wcag22New: true, description: 'Help mechanisms appear in the same relative location across repeated pages.' },
  { id: '3.3.1', level: 'A', principle: 'Understandable', title: 'Error Identification', staticCheckable: false, description: 'Validation errors clearly identify the field and problem in text.' },
  { id: '3.3.2', level: 'A', principle: 'Understandable', title: 'Labels or Instructions', staticCheckable: true, description: 'Inputs provide visible labels or instructions for required formats.' },
  { id: '3.3.3', level: 'AA', principle: 'Understandable', title: 'Error Suggestion', staticCheckable: false, description: 'When input errors are detected, actionable correction suggestions are shown.' },
  { id: '3.3.4', level: 'AA', principle: 'Understandable', title: 'Error Prevention (Legal, Financial, Data)', staticCheckable: false, description: 'Irreversible legal, financial, or data submissions can be reversed, checked, or confirmed.' },
  { id: '3.3.7', level: 'A', principle: 'Understandable', title: 'Redundant Entry', staticCheckable: false, wcag22New: true, description: 'Previously entered information in the same process is auto-populated or selectable.' },
  { id: '3.3.8', level: 'AA', principle: 'Understandable', title: 'Accessible Authentication (Minimum)', staticCheckable: false, wcag22New: true, description: 'Sign-in avoids cognitive function tests unless password managers or alternatives work.' },
  { id: '4.1.2', level: 'A', principle: 'Robust', title: 'Name, Role, Value', staticCheckable: true, description: 'Interactive controls expose an accurate accessible name, role, and state.' },
  { id: '4.1.3', level: 'AA', principle: 'Robust', title: 'Status Messages', staticCheckable: false, description: 'Dynamic status and toast updates are announced via role="status", role="alert", or aria-live.' }
];

export const DEFAULT_KEYBOARD_CHECKS: Omit<KeyboardCheckItem, 'status' | 'note'>[] = [
  { id: 'kb-skip-link', label: 'First Tab press reveals working Skip to main content link', wcag: '2.4.1', description: 'Reload page, press Tab once, press Enter, and confirm focus moves into main content.' },
  { id: 'kb-tab-order', label: 'Tab order follows logical visual reading sequence', wcag: '2.4.3', description: 'Step forward with Tab and backward with Shift+Tab across header, content, and footer.' },
  { id: 'kb-focus-visible', label: 'Every focused element shows a clear high-contrast indicator', wcag: '2.4.7', description: 'Confirm no link, button, or input loses its focus ring or outline.' },
  { id: 'kb-focus-obscured', label: 'Focused items are never fully covered by sticky headers/banners', wcag: '2.4.11', description: 'Tab through sections while scrolled; check cookie bars, sticky navs, and chat buttons.' },
  { id: 'kb-no-trap', label: 'No keyboard traps inside modals, dropdowns, or widgets', wcag: '2.1.2', description: 'Open dialogs/menus, verify Escape closes them and focus returns to the trigger button.' },
  { id: 'kb-reflow-320', label: 'Content reflows cleanly at 320px width with no horizontal scroll', wcag: '1.4.10', description: 'Resize viewport to 320x568 (or 400% zoom) and confirm text stays readable and usable.' },
  { id: 'kb-zoom-200', label: 'All text and controls remain unclipped at 200% browser zoom', wcag: '1.4.4', description: 'Increase browser zoom to 200% and verify buttons, cards, and navigation do not overlap.' },
  { id: 'kb-text-spacing', label: 'No clipping with custom W3C text spacing overrides', wcag: '1.4.12', description: 'Check containers with 1.5x line height, 0.12em letter spacing, and 0.16em word spacing.' },
  { id: 'kb-target-size', label: 'Pointer targets meet 24x24px minimum size or spacing', wcag: '2.5.8', description: 'Inspect small icon buttons, pagination dots, and close controls on desktop and mobile.' },
  { id: 'kb-sr-announce', label: 'Errors, toasts, and async updates are announced cleanly', wcag: '4.1.3', description: 'Trigger form validation or filter updates with a screen reader (NVDA, VoiceOver, or Narrator).' }
];

export const WCAG_CRITERION_MAP = new Map<string, WcagCriterionSpec>(
  WCAG_22_AA_CRITERIA.map((c) => [c.id, c])
);

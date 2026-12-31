import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { runWcag22BehavioralChecks } from './checks/wcag22-behavioral';
import { extractAccessibilityInsightsInstances } from './extractors/accessibility-insights';
import { writeAuditOutputs } from './reporters/earl-sarif-writer';
import { formatFindingId, type ImpactSeverity, type RouteAuditResult, type StandardizedFinding } from './types';

const BASE_URL = process.env.A11Y_BASE_URL || 'http://localhost:3000';
const ROUTES = (process.env.A11Y_ROUTES || '/').split(',').map((r) => r.trim()).filter(Boolean);

const collectedResults: RouteAuditResult[] = [];

function extractWcagScFromAxeTags(tags: string[]): string {
  for (const tag of tags) {
    const match = /^wcag(\d)(\d)(\d+)$/.exec(tag);
    if (match) {
      return `${match[1]}.${match[2]}.${match[3]}`;
    }
  }
  return '4.1.2';
}

function extractActRuleFromAxeTags(tags: string[]): string {
  const actTag = tags.find((t) => t.startsWith('ACT-'));
  return actTag ? actTag.replace(/^ACT-/, '') : 'ACT-NA';
}

test.describe('WCAG 2.2 Level AA Assessment & Behavioral Audit', () => {
  for (const route of ROUTES) {
    test(`Assess route: ${route}`, async ({ page }) => {
      const targetUrl = new URL(route, BASE_URL).toString();
      await page.goto(targetUrl, { waitUntil: 'networkidle' });

      // 1. Run axe-core explicitly scoped to WCAG 2.0, 2.1, and 2.2 Level A & AA
      const axeResults = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
        .analyze();

      const axeFindings: StandardizedFinding[] = axeResults.violations.flatMap((violation) => {
        const wcagCriterion = extractWcagScFromAxeTags(violation.tags);
        const actRuleId = extractActRuleFromAxeTags(violation.tags);
        const severity = (violation.impact || 'moderate') as ImpactSeverity;

        return violation.nodes.map((node) => ({
          id: formatFindingId(wcagCriterion, actRuleId, violation.id),
          wcagCriterion,
          actRuleId,
          ruleSlug: violation.id,
          severity,
          route,
          selector: node.target.join(' '),
          message: `${violation.help}: ${node.failureSummary || violation.description}`,
          source: 'axe-core' as const,
        }));
      });

      // 2. Extract Microsoft Accessibility Insights Assessment instance tables & AOM snapshot
      const insights = await extractAccessibilityInsightsInstances(page, route);

      // 3. Execute Playwright WCAG 2.2 behavioral checks (2.4.11, 2.5.8, 1.4.12, 1.4.10)
      const behavioral = await runWcag22BehavioralChecks(page, route, insights.instances.tabStops);

      const routeFindings = [...axeFindings, ...insights.findings, ...behavioral.findings];

      collectedResults.push({
        route,
        url: targetUrl,
        instances: insights.instances,
        findings: routeFindings,
        executedRules: [...axeResults.passes.map((p) => p.id), ...behavioral.executedRules],
      });

      const blockers = routeFindings.filter((f) => f.severity === 'critical' || f.severity === 'serious');
      expect(
        blockers,
        `Found ${blockers.length} Critical/Serious WCAG 2.2 AA violations on ${route}:\n${blockers
          .map((b) => `  - ${b.id} (${b.selector}): ${b.message}`)
          .join('\n')}`
      ).toHaveLength(0);
    });
  }

  test.afterAll(() => {
    const earl = writeAuditOutputs(collectedResults, 'reports');
    console.log(
      `W3C EARL JSON-LD written: ${earl.summary.passed} passed, ${earl.summary.failed} failed, ${earl.summary.manualReviewRequired} manual review required.`
    );
  });
});
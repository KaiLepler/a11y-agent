import fs from "node:fs";
import path from "node:path";

const EARL_INPUT_PATH = process.env.A11Y_EARL_PATH || "reports/a11y-earl-results.json";
const OUTPUT_DIR = process.env.A11Y_REPORT_DIR || "reports";

const PRODUCT_NAME = process.env.A11Y_PRODUCT_NAME || "Web Application";
const PRODUCT_VERSION = process.env.A11Y_PRODUCT_VERSION || process.env.CI_COMMIT_SHORT_SHA || "Current Build";
const ORG_NAME = process.env.A11Y_ORG_NAME || "[Organization Name]";
const CONTACT_EMAIL = process.env.A11Y_CONTACT_EMAIL || "[accessibility@example.com]";
const ENFORCEMENT_BODY = process.env.A11Y_ENFORCEMENT_BODY || "[National Market Surveillance / Enforcement Authority]";

if (!fs.existsSync(EARL_INPUT_PATH)) {
  console.error(`ERROR: EARL input file not found at ${EARL_INPUT_PATH}. Run Playwright WCAG 2.2 audit first.`);
  process.exit(1);
}

const earlDoc = JSON.parse(fs.readFileSync(EARL_INPUT_PATH, "utf8"));
const assertions = Array.isArray(earlDoc["@graph"]) ? earlDoc["@graph"] : [];
const reportDate = (earlDoc["dct:date"] || new Date().toISOString()).slice(0, 10);
const auditedRoutes = assertions[0]?.["earl:subject"]?.title || "/";
const baseUrl = assertions[0]?.["earl:subject"]?.source || "http://localhost:3000";

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

function escapeMarkdownCell(text) {
  return String(text || "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n+/g, "<br>");
}

function escapeXml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function collectDeduplicatedFindings(graph) {
  const seen = new Set();
  const deduped = [];

  for (const assertion of graph) {
    const findings = assertion["earl:result"]?.findings || [];
    for (const f of findings) {
      const key = `${f.id}::${f.route}::${f.selector}::${f.message}`;
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(f);
      }
    }
  }
  return deduped;
}

/**
 * 1. Generate ITI VPAT 2.5Rev — International Edition (INT)
 */
function buildVpat25IntReport(graph) {
  const mapAssertionToVpatRow = (assertion) => {
    const scNumber = assertion.criterion.replace(/^WCAG-/, "");
    const criteriaLabel = `[${scNumber} ${assertion.title}](${assertion["dct:conformsTo"]})`;
    const levelLabel = `Level ${assertion.level}`;
    const outcome = assertion["earl:result"]?.outcome;
    const findings = assertion["earl:result"]?.findings || [];

    if (outcome === "earl:passed") {
      return {
        criteria: criteriaLabel,
        level: levelLabel,
        conformance: "Supports",
        remarks: escapeMarkdownCell(
          `Automated axe-core and Playwright behavioral checks passed with 0 violations across audited routes (${auditedRoutes}).`
        ),
      };
    }

    if (outcome === "earl:failed") {
      const hasCritical = findings.some((f) => f.severity === "critical");
      const conformance = hasCritical ? "Does Not Support" : "Partially Supports";
      const details = findings
        .map((f) => `${f.id} [${f.severity.toUpperCase()}] on \`${f.route}\` (\`${f.selector}\`): ${f.message}`)
        .join("<br>");
      return {
        criteria: criteriaLabel,
        level: levelLabel,
        conformance,
        remarks: escapeMarkdownCell(details),
      };
    }

    if (outcome === "earl:inapplicable") {
      return {
        criteria: criteriaLabel,
        level: levelLabel,
        conformance: "Not Applicable",
        remarks: "No matching content or media present on audited routes.",
      };
    }

    return {
      criteria: criteriaLabel,
      level: levelLabel,
      conformance: "Not Evaluated",
      remarks: escapeMarkdownCell(
        assertion["earl:result"]?.description ||
          "Requires manual human or assistive-technology verification."
      ),
    };
  };

  const levelARows = graph.filter((a) => a.level === "A").map(mapAssertionToVpatRow);
  const levelAARows = graph.filter((a) => a.level === "AA").map(mapAssertionToVpatRow);

  const renderTable = (rows) => [
    "| Criteria | Conformance Level | Remarks and Explanations |",
    "| :--- | :--- | :--- |",
    ...rows.map((r) => `| ${r.criteria} | **${r.conformance}** | ${r.remarks} |`),
  ];

  const lines = [
    `# Accessibility Conformance Report — VPAT® 2.5Rev International Edition (INT)`,
    "",
    `- **Name of Product/Version:** ${PRODUCT_NAME} (${PRODUCT_VERSION})`,
    `- **Report Date:** ${reportDate}`,
    `- **Product Description:** Web application frontend evaluated at \`${baseUrl}\` (Routes: \`${auditedRoutes}\`)`,
    `- **Contact Information:** ${CONTACT_EMAIL}`,
    `- **Evaluation Methods Used:** Automated static review, \`@axe-core/playwright\` WCAG 2.2 AA ruleset, and Playwright behavioral verification (Focus Not Obscured, Target Size, Text Spacing, 320px Reflow). Criteria requiring cognitive or screen-reader judgment are explicitly marked \`Not Evaluated\`.`,
    `- **Applicable Standards/Guidelines:**`,
    `  - Web Content Accessibility Guidelines (WCAG) 2.0, 2.1, and 2.2 (Levels A and AA)`,
    `  - Revised Section 508 standards (US)`,
    `  - EN 301 549 Accessibility requirements for ICT products and services (EU)`,
    "",
    "## Terms",
    "",
    "| Term | Definition |",
    "| :--- | :--- |",
    "| **Supports** | The functionality of the product has at least one method that meets the criterion without known defects or meets with equivalent facilitation. |",
    "| **Partially Supports** | Some functionality of the product does not meet the criterion. |",
    "| **Does Not Support** | The majority of product functionality does not meet the criterion. |",
    "| **Not Applicable** | The criterion is not relevant to the product. |",
    "| **Not Evaluated** | The product has not been evaluated against the criterion (pending manual assistive-technology verification). |",
    "",
    "## WCAG 2.2 Report",
    "",
    "### Table 1: Success Criteria, Level A",
    "",
    ...renderTable(levelARows),
    "",
    "### Table 2: Success Criteria, Level AA",
    "",
    ...renderTable(levelAARows),
    "",
    "## EN 301 549 & Revised Section 508 Cross-Reference Summary",
    "",
    "| Standard Chapter / Clause | Conformance Level | Remarks and Explanations |",
    "| :--- | :--- | :--- |",
    "| **EN 301 549 Clause 9 (Web) & Clause 11 (Software)** | See WCAG 2.2 Tables 1 & 2 | Directly incorporates WCAG 2.2 Level A & AA criteria above. |",
    "| **EN 301 549 Clause 4 (Functional Performance Statements)** | **Not Evaluated** | Requires manual assistive-technology testing across visual, auditory, motor, and cognitive user profiles. |",
    "| **Revised Section 508 Chapter 3 (Functional Performance Criteria)** | **Not Evaluated** | Requires manual screen-reader and keyboard-only user journey sign-off. |",
    "| **Revised Section 508 Chapter 5 (E205 Electronic Content / E207 Software)** | See WCAG 2.2 Tables 1 & 2 | Incorporates WCAG Level A & AA success criteria above. |",
    "",
  ];

  return lines.join("\n");
}

/**
 * 2. Generate EU Model Accessibility Statement (EN 301 549 / EAA)
 */
function buildEuAccessibilityStatement(graph) {
  const failedAssertions = graph.filter((a) => a["earl:result"]?.outcome === "earl:failed");
  const manualAssertions = graph.filter((a) => a["earl:result"]?.outcome === "earl:cantTell");

  let complianceStatus;
  let statusExplanation;

  if (failedAssertions.length > 0) {
    complianceStatus = "Partially compliant";
    statusExplanation = `This service is **partially compliant** with **EN 301 549** and **WCAG 2.2 Level AA** due to ${failedAssertions.length} non-compliant success criterion/criteria listed below.`;
  } else if (manualAssertions.length > 0) {
    complianceStatus = "Partially compliant (Automated Checks Passed — Manual Audit Pending)";
    statusExplanation = `All automated and behavioral Playwright checks for **EN 301 549 / WCAG 2.2 Level AA** passed with zero defects; however, **${manualAssertions.length}** criteria require manual assistive-technology sign-off before declaring full compliance.`;
  } else {
    complianceStatus = "Fully compliant";
    statusExplanation = "This service is **fully compliant** with **EN 301 549** and **WCAG 2.2 Level AA**.";
  }

  const lines = [
    "# Accessibility Statement (EU Model Format — EN 301 549 / EAA)",
    "",
    `${ORG_NAME} is committed to making **${PRODUCT_NAME}** accessible in accordance with **EN 301 549** and the **European Accessibility Act (Directive (EU) 2019/882)**.`,
    "",
    `This accessibility statement applies to **${PRODUCT_NAME}** (\`${baseUrl}\`, evaluated routes: \`${auditedRoutes}\`).`,
    "",
    "## Compliance Status",
    "",
    `- **Status:** **${complianceStatus}**`,
    `- **Summary:** ${statusExplanation}`,
    "",
    "## Non-Accessible Content",
    "",
    "### 1. Non-Compliance with EN 301 549 / WCAG 2.2 Level AA",
    "",
  ];

  if (failedAssertions.length === 0) {
    lines.push("- No automated or behavioral non-compliances detected in the current build.");
  } else {
    for (const assertion of failedAssertions) {
      const sc = assertion.criterion.replace(/^WCAG-/, "");
      lines.push(`- **WCAG ${sc} (${assertion.title} — Level ${assertion.level} / EN 301 549 Clause 9):**`);
      for (const f of assertion["earl:result"]?.findings || []) {
        lines.push(`  - \`${f.id}\` [${f.severity.toUpperCase()}] on \`${f.route}\` (\`${f.selector}\`): ${f.message}`);
      }
    }
  }

  lines.push("");
  lines.push("### 2. Criteria Pending Manual Assistive-Technology Verification");
  lines.push("");
  lines.push(
    "The following WCAG 2.2 Level A/AA criteria cannot be conclusively verified by automated browser testing and remain open for manual specialist review:"
  );
  lines.push("");

  for (const assertion of manualAssertions) {
    const sc = assertion.criterion.replace(/^WCAG-/, "");
    lines.push(`- **WCAG ${sc} — ${assertion.title}** (Level ${assertion.level})`);
  }

  lines.push("");
  lines.push("### 3. Disproportionate Burden & Out-of-Scope Content");
  lines.push("");
  lines.push("- None claimed unless explicitly documented in the release compliance addendum.");
  lines.push("");
  lines.push("## Preparation of This Accessibility Statement");
  lines.push("");
  lines.push(`- **Prepared on:** ${reportDate}`);
  lines.push(`- **Last reviewed on:** ${reportDate}`);
  lines.push(
    `- **Assessment method:** Actual evaluation carried out via automated Playwright + \`@axe-core/playwright\` WCAG 2.2 Level AA assessment suite (machine-readable evidence: \`reports/a11y-earl-results.json\`).`
  );
  lines.push("");
  lines.push("## Feedback and Contact Information");
  lines.push("");
  lines.push(
    `If you encounter accessibility barriers or require information in an accessible format, please contact ${ORG_NAME} at **${CONTACT_EMAIL}**.`
  );
  lines.push("");
  lines.push("## Enforcement Procedure");
  lines.push("");
  lines.push(
    `If you do not receive a satisfactory response to your accessibility feedback within the statutory timeframe, you may contact the competent national enforcement body: **${ENFORCEMENT_BODY}**.`
  );
  lines.push("");

  return lines.join("\n");
}

/**
 * 3. Generate GitLab Merge Request Accessibility Report (gl-accessibility.json)
 * Matches GitLab's Pa11y JSON schema for artifacts:reports:accessibility.
 */
function buildGitLabAccessibilityJson(dedupedFindings) {
  const severityToGitLabType = (severity) => {
    if (severity === "critical" || severity === "serious") {
      return { type: "error", typeCode: 1 };
    }
    if (severity === "moderate") {
      return { type: "warning", typeCode: 2 };
    }
    return { type: "notice", typeCode: 3 };
  };

  const issues = dedupedFindings.map((f) => {
    const mapped = severityToGitLabType(f.severity);
    return {
      code: f.id,
      type: mapped.type,
      typeCode: mapped.typeCode,
      message: `[${f.severity.toUpperCase()}] ${f.message}`,
      context: `Route: ${f.route} | Source: ${f.source}`,
      selector: f.selector,
      runner: "playwright-wcag22-assessment",
      runnerExtras: {
        wcagCriterion: f.wcagCriterion,
        actRuleId: f.actRuleId,
        ruleSlug: f.ruleSlug,
        severity: f.severity,
        route: f.route,
      },
    };
  });

  return JSON.stringify(
    {
      documentTitle: `${PRODUCT_NAME} — WCAG 2.2 Level AA Assessment`,
      pageUrl: baseUrl,
      issues,
    },
    null,
    2
  );
}

/**
 * 4. Generate JUnit XML Report (a11y-junit.xml) for GitLab MR Tests Tab
 */
function buildJUnitXml(graph) {
  const totalTests = graph.length;
  const failures = graph.filter((a) => a["earl:result"]?.outcome === "earl:failed").length;
  const skipped = graph.filter(
    (a) =>
      a["earl:result"]?.outcome === "earl:cantTell" ||
      a["earl:result"]?.outcome === "earl:inapplicable"
  ).length;

  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<testsuites name="WCAG 2.2 Level AA Compliance Suite" tests="${totalTests}" failures="${failures}" skipped="${skipped}">`,
    `  <testsuite name="WCAG-2.2-AA" tests="${totalTests}" failures="${failures}" skipped="${skipped}" timestamp="${escapeXml(earlDoc["dct:date"] || new Date().toISOString())}">`,
  ];

  for (const assertion of graph) {
    const classname = `WCAG22.Level${assertion.level}`;
    const testName = `${assertion.criterion} — ${assertion.title}`;
    const outcome = assertion["earl:result"]?.outcome;
    const findings = assertion["earl:result"]?.findings || [];

    if (outcome === "earl:failed") {
      const failureSummary = `${findings.length} WCAG 2.2 Level ${assertion.level} violation(s)`;
      const failureBody = findings
        .map((f) => `${f.id} [${f.severity.toUpperCase()}] (${f.route} -> ${f.selector}): ${f.message}`)
        .join("\n");

      lines.push(`    <testcase classname="${escapeXml(classname)}" name="${escapeXml(testName)}" time="0">`);
      lines.push(
        `      <failure message="${escapeXml(failureSummary)}" type="WCAG22Violation">${escapeXml(failureBody)}</failure>`
      );
      lines.push(`    </testcase>`);
    } else if (outcome === "earl:cantTell" || outcome === "earl:inapplicable") {
      const skipMsg = assertion["earl:result"]?.description || "Requires manual verification";
      lines.push(`    <testcase classname="${escapeXml(classname)}" name="${escapeXml(testName)}" time="0">`);
      lines.push(`      <skipped message="${escapeXml(skipMsg)}" />`);
      lines.push(`    </testcase>`);
    } else {
      lines.push(`    <testcase classname="${escapeXml(classname)}" name="${escapeXml(testName)}" time="0" />`);
    }
  }

  lines.push("  </testsuite>");
  lines.push("</testsuites>");

  return lines.join("\n");
}

// Execute transformations and write all four artifacts
const dedupedFindings = collectDeduplicatedFindings(assertions);

const outputs = [
  {
    file: path.join(OUTPUT_DIR, "a11y-acr-vpat25-int.md"),
    content: buildVpat25IntReport(assertions),
  },
  {
    file: path.join(OUTPUT_DIR, "a11y-eu-statement.md"),
    content: buildEuAccessibilityStatement(assertions),
  },
  {
    file: path.join(OUTPUT_DIR, "gl-accessibility.json"),
    content: buildGitLabAccessibilityJson(dedupedFindings),
  },
  {
    file: path.join(OUTPUT_DIR, "a11y-junit.xml"),
    content: buildJUnitXml(assertions),
  },
];

for (const out of outputs) {
  fs.writeFileSync(out.file, out.content, "utf8");
  console.log(`Generated ${out.file}`);
}
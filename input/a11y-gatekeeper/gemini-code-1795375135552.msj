import fs from "node:fs";

const COMMENT_MARKER = "<!-- a11y-wcag22-gate-summary -->";

const {
  CI_API_V4_URL,
  CI_PROJECT_ID,
  CI_MERGE_REQUEST_IID,
  CI_COMMIT_SHORT_SHA = "local",
  CI_JOB_URL = "",
  A11Y_REPORT_FORMAT = "INT",
  GITLAB_A11Y_BOT_TOKEN,
} = process.env;

if (!CI_API_V4_URL || !CI_PROJECT_ID || !CI_MERGE_REQUEST_IID) {
  console.log("Not running inside a GitLab Merge Request context; skipping MR comment.");
  process.exit(0);
}

if (!GITLAB_A11Y_BOT_TOKEN) {
  console.warn("WARNING: GITLAB_A11Y_BOT_TOKEN is not set; skipping GitLab MR summary comment.");
  process.exit(0);
}

function escapeMarkdownCell(text) {
  return String(text || "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n+/g, "<br>");
}

/**
 * Aggregate W3C EARL JSON-LD assertions by unique WCAG 2.2 criterion
 * and extract Azure OpenAI semantic pre-assessment results if present.
 * Precedence across routes: failed > passed > cantTell (manual review).
 */
function parseEarlSummary(earlPath) {
  const criterionMap = new Map();
  const failedDetails = [];
  const aiNotesMap = new Map();

  if (!fs.existsSync(earlPath)) {
    return {
      passed: 0,
      failed: 0,
      manual: 0,
      failedDetails,
      aiAssessment: null,
      aiNotes: [],
      available: false,
    };
  }

  const earl = JSON.parse(fs.readFileSync(earlPath, "utf8"));
  const assertions = Array.isArray(earl["@graph"])
    ? earl["@graph"].filter((node) => node["@type"] === "earl:Assertion" || node.result)
    : Array.isArray(earl.assertions)
      ? earl.assertions
      : [];

  for (const item of assertions) {
    const criterion =
      item.criterion ||
      item["dct:conformsTo"] ||
      item.test?.id ||
      item.test ||
      "unknown";
    const outcome = item["earl:result"]?.outcome || item.result?.outcome || item.outcome || "";
    const existing = criterionMap.get(criterion);

    if (outcome.includes("failed")) {
      criterionMap.set(criterion, "failed");
      const msg =
        item["earl:result"]?.description ||
        item.result?.description ||
        item.description ||
        "WCAG 2.2 AA check failed";
      const target = item["earl:subject"]?.title || item.subject?.title || item.route || "";
      failedDetails.push(`\`${criterion}\`${target ? ` (${target})` : ""}: ${msg}`);
    } else if (outcome.includes("passed") && existing !== "failed") {
      criterionMap.set(criterion, "passed");
    } else if (outcome.includes("cantTell") && !existing) {
      criterionMap.set(criterion, "manual");
    }

    // Collect AI-assisted review notes attached by scripts/ai-a11y-critic.ts
    if (Array.isArray(item.aiAssistedNotes)) {
      for (const note of item.aiAssistedNotes) {
        const key = `${note.category}::${note.route}::${note.selector}::${note.elementSummary}`;
        if (!aiNotesMap.has(key)) {
          aiNotesMap.set(key, note);
        }
      }
    }
  }

  let passed = 0;
  let failed = 0;
  let manual = 0;

  for (const status of criterionMap.values()) {
    if (status === "passed") passed++;
    else if (status === "failed") failed++;
    else if (status === "manual") manual++;
  }

  return {
    passed,
    failed,
    manual,
    failedDetails,
    aiAssessment: earl.aiAssistedAssessment || null,
    aiNotes: Array.from(aiNotesMap.values()),
    available: true,
  };
}

/**
 * Parse SARIF to distinguish blocking (error = Critical/Serious) vs non-blocking warnings.
 */
function parseSarifBlockers(sarifPath) {
  const blockers = [];
  if (!fs.existsSync(sarifPath)) return blockers;

  const sarif = JSON.parse(fs.readFileSync(sarifPath, "utf8"));
  for (const run of sarif.runs || []) {
    for (const res of run.results || []) {
      if (res.level === "error") {
        const loc = res.locations?.[0]?.physicalLocation?.artifactLocation?.uri || "";
        blockers.push(
          `**${res.ruleId}**${loc ? ` (\`${loc}\`)` : ""}: ${res.message?.text || "Critical/Serious violation"}`
        );
      }
    }
  }
  return blockers;
}

/**
 * Parse A11Y-TODO.md for open static review items grouped by severity.
 */
function parseStaticBacklog(todoPath) {
  const result = { critical: [], serious: [], moderate: [] };
  if (!fs.existsSync(todoPath)) return result;

  const lines = fs.readFileSync(todoPath, "utf8").split(/\r?\n/);
  let section = null;

  for (const line of lines) {
    if (/^###\s+Critical\b/i.test(line)) section = "critical";
    else if (/^###\s+Serious\b/i.test(line)) section = "serious";
    else if (/^###\s+Moderate\b/i.test(line)) section = "moderate";
    else if (/^###\s+/.test(line) || /^##\s+/.test(line)) section = null;
    else if (section && /^\s*-\s*\[\s*\]/.test(line)) {
      result[section].push(line.replace(/^\s*-\s*\[\s*\]\s*/, "").trim());
    }
  }

  return result;
}

function formatAiCategoryLabel(category) {
  switch (category) {
    case "image-alt-text":
      return "Image Alt Text";
    case "ambiguous-link-label":
      return "Link Label";
    case "form-error-clarity":
      return "Form Error Clarity";
    default:
      return category;
  }
}

function buildMarkdownComment() {
  const earl = parseEarlSummary("reports/a11y-earl-results.json");
  const sarifBlockers = parseSarifBlockers("reports/a11y-results.sarif");
  const staticTodo = parseStaticBacklog("A11Y-TODO.md");

  const staticBlockerCount = staticTodo.critical.length + staticTodo.serious.length;
  const totalBlockers = sarifBlockers.length + staticBlockerCount;
  const gatePassed = totalBlockers === 0 && fs.existsSync("reports/a11y-results.sarif");

  const statusHeadline = gatePassed
    ? "### :white_check_mark: WCAG 2.2 Level AA Accessibility Gate — PASSED"
    : "### :x: WCAG 2.2 Level AA Accessibility Gate — BLOCKED";

  const reportFileMap = {
    INT: "a11y-acr-vpat25-int.md",
    EU: "a11y-eu-statement.md",
    US: "a11y-acr-vpat25-508.md",
    APAC: "a11y-apac-statement.md",
  };
  const reportFilename = reportFileMap[A11Y_REPORT_FORMAT] || "a11y-acr-vpat25-int.md";
  const artifactsLink = CI_JOB_URL
    ? `[Download Compliance Reports (${A11Y_REPORT_FORMAT})](${CI_JOB_URL}/artifacts/browse/reports)`
    : `\`reports/${reportFilename}\``;

  const lines = [
    COMMENT_MARKER,
    statusHeadline,
    "",
    `Evaluated commit \`${CI_COMMIT_SHORT_SHA}\` against **WCAG 2.2 Level AA** (${artifactsLink}).`,
    "",
    "| Assessment Category | Passed | Failed / Flagged | Manual Review Required |",
    "| :--- | :---: | :---: | :---: |",
    `| **Playwright Dynamic Audit (WCAG 2.2 AA Criteria)** | ${earl.available ? earl.passed : "N/A"} | ${earl.available ? earl.failed : "N/A"} | ${earl.available ? earl.manual : "N/A"} |`,
    `| **Static Branch Review (\`A11Y-TODO.md\`)** | — | ${staticBlockerCount} Critical/Serious (${staticTodo.moderate.length} Moderate) | — |`,
  ];

  // Add AI Semantic & Multimodal Critic summary row when aiAssistedAssessment is present
  if (earl.aiAssessment?.summary) {
    const aiSum = earl.aiAssessment.summary;
    lines.push(
      `| **AI Semantic Critic (Alt Text, Links, Form Errors)** | ${aiSum.passed ?? 0} | ${aiSum.potentialDefects ?? 0} potential defect(s) | ${aiSum.needsHumanReview ?? 0} |`
    );
  }

  lines.push("");

  // 1. Deterministic CI Gate Blockers (Playwright Critical/Serious + Static Backlog)
  if (totalBlockers > 0) {
    lines.push("<details open>");
    lines.push(`<summary><strong>Blocking Issues to Resolve (${totalBlockers})</strong></summary>`);
    lines.push("");

    for (const blocker of sarifBlockers) {
      lines.push(`- **[Playwright]** ${blocker}`);
    }
    for (const item of staticTodo.critical) {
      lines.push(`- **[Static — Critical]** ${item}`);
    }
    for (const item of staticTodo.serious) {
      lines.push(`- **[Static — Serious]** ${item}`);
    }

    lines.push("");
    lines.push("</details>");
    lines.push("");
  }

  // 2. AI-Assisted Semantic & Multimodal Pre-Assessment Findings (Advisory / Pre-Audit)
  if (earl.aiAssessment) {
    const flaggedAiNotes = earl.aiNotes.filter((n) => n.verdict !== "PASS");
    const routeSummaries = Array.isArray(earl.aiAssessment.routeSummaries)
      ? earl.aiAssessment.routeSummaries
      : [];

    lines.push(flaggedAiNotes.length > 0 ? "<details open>" : "<details>");
    lines.push(
      `<summary><strong>AI-Assisted Semantic Pre-Assessment (${flaggedAiNotes.length} flagged of ${earl.aiAssessment.summary?.totalEvaluated ?? earl.aiNotes.length} evaluated)</strong></summary>`
    );
    lines.push("");
    lines.push(`- **Evaluator:** \`${earl.aiAssessment.assertedBy || "AzureOpenAI-Semantic-Critic"}\``);

    for (const summary of routeSummaries) {
      lines.push(`- ${summary}`);
    }

    lines.push("");

    if (flaggedAiNotes.length === 0) {
      lines.push("All evaluated image alt texts (`1.1.1`), link labels (`2.4.4`), and form error messages (`3.3.1`–`3.3.3`) passed AI semantic review.");
    } else {
      lines.push("| Category (WCAG) | Verdict | Route & Selector | Element | Finding & Suggested Fix |");
      lines.push("| :--- | :--- | :--- | :--- | :--- |");

      for (const note of flaggedAiNotes) {
        const catLabel = `**${formatAiCategoryLabel(note.category)}** (\`${note.wcagCriterion}\`)`;
        const verdictBadge =
          note.verdict === "POTENTIAL_DEFECT"
            ? ":warning: `POTENTIAL_DEFECT`"
            : ":mag: `NEEDS_HUMAN_REVIEW`";
        const locationCell = escapeMarkdownCell(`\`${note.route}\`<br>\`${note.selector}\``);
        const elementCell = escapeMarkdownCell(note.elementSummary);
        const detailCell = escapeMarkdownCell(
          `${note.reasoning} **Suggestion:** ${note.suggestedFix}`
        );

        lines.push(
          `| ${catLabel} | ${verdictBadge} | ${locationCell} | ${elementCell} | ${detailCell} |`
        );
      }
    }

    lines.push("");
    lines.push("</details>");
    lines.push("");
  }

  // 3. Compliance Governance Footer
  if (earl.manual > 0) {
    lines.push(
      `> **Compliance Governance Note:** **${earl.manual}** WCAG 2.2 AA criteria require human/assistive-technology verification (\`earl:cantTell\`) and remain \`Not Evaluated\` in \`${reportFilename}\` until manual sign-off is completed. AI-assisted semantic findings above are advisory pre-assessments and do not block merges unless promoted to \`A11Y-TODO.md\`.`
    );
  }

  return lines.join("\n");
}

async function upsertMergeRequestNote(body) {
  const baseUrl = `${CI_API_V4_URL}/projects/${encodeURIComponent(CI_PROJECT_ID)}/merge_requests/${CI_MERGE_REQUEST_IID}/notes`;
  const headers = {
    "PRIVATE-TOKEN": GITLAB_A11Y_BOT_TOKEN,
    "Content-Type": "application/json",
  };

  const listRes = await fetch(`${baseUrl}?per_page=100&sort=desc`, { headers });
  if (!listRes.ok) {
    throw new Error(`Failed to fetch MR notes (${listRes.status}): ${await listRes.text()}`);
  }

  const notes = await listRes.json();
  const existingNote = notes.find(
    (note) => typeof note.body === "string" && note.body.includes(COMMENT_MARKER)
  );

  if (existingNote) {
    const updateRes = await fetch(`${baseUrl}/${existingNote.id}`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ body }),
    });
    if (!updateRes.ok) {
      throw new Error(`Failed to update MR note ${existingNote.id} (${updateRes.status}): ${await updateRes.text()}`);
    }
    console.log(`Updated existing WCAG 2.2 AA summary comment (note #${existingNote.id}) on MR !${CI_MERGE_REQUEST_IID}.`);
  } else {
    const createRes = await fetch(baseUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({ body }),
    });
    if (!createRes.ok) {
      throw new Error(`Failed to create MR note (${createRes.status}): ${await createRes.text()}`);
    }
    const created = await createRes.json();
    console.log(`Posted new WCAG 2.2 AA summary comment (note #${created.id}) on MR !${CI_MERGE_REQUEST_IID}.`);
  }
}

const markdownBody = buildMarkdownComment();
await upsertMergeRequestNote(markdownBody);
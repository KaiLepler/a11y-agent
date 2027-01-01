import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  AI_REVIEW_MODEL,
  AiReviewError,
  isAiReviewConfigured,
  runAiSemanticReview
} from './server/aiReviewer.js';
import {
  getPlaywrightAvailability,
  runPlaywrightSampleScan,
  runPlaywrightUrlScan
} from './server/playwrightRunner.js';
import { safeFetchHtml } from './server/safeFetch.js';
import { scanHtmlDocument } from './server/scanner.js';
import { SAMPLE_CIVIC_PORTAL_HTML, SAMPLE_CIVIC_PORTAL_URL } from './src/data/sampleHtml.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

const scanUrlSchema = z.object({
  url: z.string().trim().min(4).max(2048)
});

const scanPlaywrightSchema = z.object({
  url: z.string().trim().min(4).max(2048),
  maxTabSteps: z.number().int().min(5).max(80).optional()
});

const scanHtmlSchema = z.object({
  html: z.string().min(1).max(2_000_000),
  label: z.string().trim().max(180).optional(),
  url: z.string().trim().max(2048).optional()
});

const aiReviewSchema = z.object({
  targetLabel: z.string().trim().max(200),
  targetUrl: z.string().trim().max(2048),
  lang: z.string().max(40).nullable(),
  title: z.string().max(300),
  headings: z
    .array(
      z.object({
        level: z.number().int().min(1).max(6),
        text: z.string().max(300),
        isEmpty: z.boolean(),
        isSkippedLevel: z.boolean()
      })
    )
    .max(60),
  landmarks: z
    .array(
      z.object({
        role: z.string().max(60),
        tagName: z.string().max(60),
        label: z.string().max(200)
      })
    )
    .max(40),
  images: z
    .array(
      z.object({
        src: z.string().max(300),
        alt: z.string().max(400).nullable(),
        isDecorative: z.boolean(),
        issue: z.string().max(200).nullable()
      })
    )
    .max(60),
  formControls: z
    .array(
      z.object({
        tagName: z.string().max(40),
        type: z.string().max(40),
        label: z.string().max(200),
        required: z.boolean(),
        autocomplete: z.string().max(80).nullable(),
        issue: z.string().max(200).nullable()
      })
    )
    .max(60),
  links: z
    .array(
      z.object({
        text: z.string().max(200),
        href: z.string().max(300),
        opensNewTab: z.boolean(),
        issue: z.string().max(200).nullable()
      })
    )
    .max(80),
  ariaSnapshot: z.string().max(16_000).optional(),
  tabStopCount: z.number().int().min(0).max(500),
  findings: z
    .array(
      z.object({
        wcagCriterion: z.string().max(20).nullable(),
        severity: z.string().max(30),
        title: z.string().max(250),
        selector: z.string().max(250)
      })
    )
    .max(100),
  pendingCriteria: z
    .array(
      z.object({
        id: z.string().max(20),
        level: z.enum(['A', 'AA']),
        title: z.string().max(160),
        description: z.string().max(400)
      })
    )
    .max(55),
  pendingChecklist: z
    .array(
      z.object({
        id: z.string().max(40),
        theme: z.string().max(80),
        title: z.string().max(260),
        wcag: z.array(z.string().max(30)).max(12)
      })
    )
    .max(75)
});

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '3mb' }));

  app.get('/api/health', (_req, res) => {
    const pw = getPlaywrightAvailability();
    res.json({
      ok: true,
      mode: 'deterministic-local',
      playwrightAvailable: pw.available,
      browserEngine: pw.engineLabel,
      aiReviewAvailable: isAiReviewConfigured(),
      aiModel: AI_REVIEW_MODEL
    });
  });

  app.post('/api/scan-url', async (req, res) => {
    const parsed = scanUrlSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid public http:// or https:// URL.' });
      return;
    }

    try {
      const fetched = await safeFetchHtml(parsed.data.url);
      const hostname = new URL(fetched.finalUrl).hostname;
      const result = scanHtmlDocument({
        html: fetched.html,
        targetUrl: fetched.finalUrl,
        targetLabel: hostname,
        sourceType: 'live-url',
        httpStatus: fetched.httpStatus,
        responseTimeMs: fetched.responseTimeMs,
        htmlSizeBytes: fetched.htmlSizeBytes,
        headers: fetched.headers,
        redirectChain: fetched.redirectChain,
        note: 'Static HTML & HTTP header inspection (client-side JavaScript is not executed). Complete manual keyboard and assistive-technology checks in Step 3.'
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch the requested URL.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/scan-playwright', async (req, res) => {
    const parsed = scanPlaywrightSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid public http:// or https:// URL.' });
      return;
    }

    try {
      const result = await runPlaywrightUrlScan(parsed.data.url, parsed.data.maxTabSteps);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Playwright browser scan failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/scan-playwright-sample', async (req, res) => {
    const maxTabs =
      typeof req.body?.maxTabSteps === 'number' ? req.body.maxTabSteps : undefined;
    try {
      const result = await runPlaywrightSampleScan(
        SAMPLE_CIVIC_PORTAL_HTML,
        SAMPLE_CIVIC_PORTAL_URL,
        maxTabs
      );
      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Playwright sample browser scan failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/scan-html', (req, res) => {
    const parsed = scanHtmlSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide non-empty HTML content (up to 2 MB).' });
      return;
    }

    const safeUrl =
      parsed.data.url && /^https?:\/\//i.test(parsed.data.url)
        ? parsed.data.url
        : 'https://uploaded-document.local/';
    const label = parsed.data.label || 'Uploaded HTML Snapshot';

    const result = scanHtmlDocument({
      html: parsed.data.html,
      targetUrl: safeUrl,
      targetLabel: label,
      sourceType: 'html-upload',
      note: 'Scanned directly from pasted/uploaded HTML markup (no HTTP headers available).'
    });
    res.json(result);
  });

  app.post('/api/scan-sample', (_req, res) => {
    const result = scanHtmlDocument({
      html: SAMPLE_CIVIC_PORTAL_HTML,
      targetUrl: SAMPLE_CIVIC_PORTAL_URL,
      targetLabel: 'Sample Civic Transit Portal',
      sourceType: 'sample',
      httpStatus: 200,
      responseTimeMs: 42,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'x-content-type-options': 'nosniff'
      },
      note: 'Built-in sample HTML fixture scanned live through the deterministic HTML scanner engine.'
    });
    res.json(result);
  });

  app.post('/api/ai-review', async (req, res) => {
    const parsed = aiReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid AI review payload.' });
      return;
    }

    try {
      const result = await runAiSemanticReview(parsed.data);
      res.json(result);
    } catch (err) {
      if (err instanceof AiReviewError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const message = err instanceof Error ? err.message : 'AI semantic review failed.';
      res.status(502).json({ error: message });
    }
  });

  const distDir = path.resolve(__dirname, 'dist');
  const hasDist = fs.existsSync(path.join(distDir, 'index.html'));

  if (!IS_PROD && !hasDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else if (IS_PROD && hasDist) {
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`[Clearcheck] Server listening at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[Clearcheck] Failed to start server:', err);
  process.exit(1);
});

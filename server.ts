import 'dotenv/config';
import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import { ThinkingLevel, Type } from '@google/genai';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { getOrCreateUser } from './src/db/users.ts';
import {
  deleteUserExpense,
  getOrSeedUserLedger,
  insertUserExpense,
  upsertUserBudget,
} from './src/db/expenses.ts';
import {
  EXPENSE_CATEGORIES,
  categoriseDescription,
  isValidCategory,
} from './src/utils/expensePipeline.ts';
import { validateExpenseInput } from './src/utils/analytics.ts';
import {
  extractGeminiError,
  getGeminiClient,
  runWithGeminiRetry,
  runWithModelFallback,
  withTimeout,
} from './src/lib/gemini.ts';

const PORT = Number(process.env.PORT) || 3000;
const PYTHON_PROJECT_DIR = path.resolve(process.cwd(), 'python_project');
const ALLOWED_PYTHON_FILES = [
  'expense_pipeline.py',
  'reconcile_check.py',
  'sample_expenses.csv',
  'dashboard_app.py',
  'requirements.txt',
  'README.md',
] as const;

const SEARCH_GROUNDING_COOLDOWN_MS = 5 * 60 * 1000;
let searchGroundingCooldownUntil = 0;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Serve GitHub-ready Python project files (strict allowlist + path confinement)
  app.get('/api/python-project', async (_req, res) => {
    try {
      const files = await Promise.all(
        ALLOWED_PYTHON_FILES.map(async (filename) => {
          const resolvedPath = path.resolve(PYTHON_PROJECT_DIR, filename);
          if (!resolvedPath.startsWith(PYTHON_PROJECT_DIR + path.sep)) {
            throw new Error('Invalid file path');
          }
          const content = await fs.readFile(resolvedPath, 'utf-8');
          return { filename, content };
        })
      );
      res.json({ files });
    } catch (error) {
      console.error('Failed to read Python project files:', error);
      res.status(500).json({ error: 'Unable to load Python project files.' });
    }
  });

  // Authenticated Cloud SQL Ledger Routes
  app.get('/api/ledger', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@user.local`;
      const displayName = req.user!.name || null;
      const user = await getOrCreateUser(uid, email, displayName);
      const ledger = await getOrSeedUserLedger(user.id);
      res.json({
        user: { uid: user.uid, email: user.email, displayName: user.displayName },
        expenses: ledger.expenses,
        budgets: ledger.budgets,
      });
    } catch (error: any) {
      console.error('GET /api/ledger error:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch ledger.' });
    }
  });

  app.post('/api/expenses', requireAuth, async (req: AuthRequest, res) => {
    try {
      const validation = validateExpenseInput({
        txDate: req.body?.txDate,
        description: req.body?.description,
        category: req.body?.category,
        amount: req.body?.amount,
        isRefund: Boolean(req.body?.isRefund),
      });

      if (!validation.valid || !validation.parsed) {
        return res.status(400).json({
          error: 'Validation failed',
          fieldErrors: validation.errors,
        });
      }

      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@user.local`;
      const user = await getOrCreateUser(uid, email, req.user!.name || null);
      const saved = await insertUserExpense(user.id, validation.parsed);
      res.status(201).json({ expense: saved });
    } catch (error: any) {
      console.error('POST /api/expenses error:', error);
      res.status(500).json({ error: error.message || 'Failed to save expense.' });
    }
  });

  app.delete('/api/expenses/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const expenseId = Number(req.params.id);
      if (!Number.isInteger(expenseId) || expenseId <= 0) {
        return res.status(400).json({ error: 'Invalid expense ID.' });
      }
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@user.local`;
      const user = await getOrCreateUser(uid, email, req.user!.name || null);
      const deleted = await deleteUserExpense(user.id, expenseId);
      if (!deleted) {
        return res.status(404).json({ error: 'Expense not found.' });
      }
      res.json({ deletedId: expenseId });
    } catch (error: any) {
      console.error('DELETE /api/expenses/:id error:', error);
      res.status(500).json({ error: error.message || 'Failed to delete expense.' });
    }
  });

  app.put('/api/budgets', requireAuth, async (req: AuthRequest, res) => {
    try {
      const category = String(req.body?.category || '').trim();
      const monthlyLimit = Number(req.body?.monthlyLimit);

      if (!isValidCategory(category)) {
        return res.status(400).json({ error: 'Invalid budget category.' });
      }
      if (!Number.isFinite(monthlyLimit) || monthlyLimit <= 0 || monthlyLimit > 10000000) {
        return res.status(400).json({ error: 'Monthly limit must be between ₹1 and ₹1,00,00,000.' });
      }

      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@user.local`;
      const user = await getOrCreateUser(uid, email, req.user!.name || null);
      const saved = await upsertUserBudget(user.id, category, Math.round(monthlyLimit));
      res.json({ budget: saved });
    } catch (error: any) {
      console.error('PUT /api/budgets error:', error);
      res.status(500).json({ error: error.message || 'Failed to update budget.' });
    }
  });

  // Server-side Gemini Deep Budget Analysis (gemini-4-hydrogen High Thinking -> gemini-3.1-flash-lite fallback)
  app.post('/api/ai/deep-analysis', async (req, res) => {
    try {
      const summary = req.body?.summary;
      const question = String(req.body?.question || '').trim().slice(0, 600);
      if (!summary || typeof summary !== 'object') {
        return res.status(400).json({ error: 'Financial summary payload is required.' });
      }

      const ai = getGeminiClient();
      const systemInstruction =
        'You are a quantitative personal finance and Indian banking analyst. Use Indian numbering format (₹1,24,500), crisp Markdown headings, and actionable numbers grounded strictly in the provided JSON. Keep the response focused and under 450 words.';
      const prompt = [
        'Analyze this Indian Rupee (INR ₹) personal expense and budget dataset as a senior retail banking financial analyst.',
        'Provide:',
        '1. Root-cause diagnosis of the biggest budget breaches and seasonal spend spikes.',
        '2. Concrete monthly savings targets in INR (₹) per over-budget category.',
        '3. Cash-flow hygiene audit covering refund recovery rate and recurring subscription/bill discipline.',
        question ? `4. Direct answer to the user question: "${question}"` : '',
        '',
        'Financial Summary JSON:',
        JSON.stringify(summary, null, 2),
      ]
        .filter(Boolean)
        .join('\n');

      const { result: response, usedFallback } = await runWithModelFallback(
        () =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: {
              systemInstruction,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.MEDIUM,
              },
            },
          }),
        () =>
          ai.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            contents: prompt,
            config: {
              systemInstruction,
            },
          }),
        15000,
        25000
      );

      res.json({
        model: usedFallback
          ? 'gemini-3.5-flash-lite'
          : 'gemini-4-hydrogen (Medium Thinking)',
        analysis: response.text || 'No analysis returned.',
      });
    } catch (error: unknown) {
      const parsed = extractGeminiError(error);
      console.error('POST /api/ai/deep-analysis error:', parsed.status, parsed.message);
      res.status(parsed.status).json({ error: parsed.message });
    }
  });

  // Server-side Gemini + Google Search Grounding for Live Indian Finance Benchmarks
  app.post('/api/ai/market-benchmarks', async (req, res) => {
    try {
      const query = String(
        req.body?.query ||
          'Current RBI repo rate, Indian CPI inflation benchmark, and top high-yield savings / fixed deposit rates in India right now'
      )
        .trim()
        .slice(0, 400);
      const monthlyNetSpend = Number(req.body?.monthlyNetSpend || 0);
      const formattedSpend = Math.round(monthlyNetSpend).toLocaleString('en-IN');

      const ai = getGeminiClient();
      const groundedPrompt = `Using current Google Search data, answer this Indian personal finance benchmark query concisely in Markdown and relate it to an average monthly household spend of ₹${formattedSpend}: ${query}`;
      const groundedSystemInstruction =
        'You are an Indian personal finance researcher. Cite concrete up-to-date Indian banking rates, RBI figures, or tax rules retrieved via Google Search. Format clearly with bullet points and keep under 350 words.';

      let interaction: any = null;
      let modelLabel = 'gemini-4-hydrogen + Google Search';
      let groundingUnavailable = Date.now() < searchGroundingCooldownUntil;

      if (!groundingUnavailable) {
        try {
          interaction = await withTimeout(
            ai.interactions.create({
              model: 'gemini-4-hydrogen',
              input: groundedPrompt,
              system_instruction: groundedSystemInstruction,
              tools: [{ type: 'google_search' }],
              generation_config: { thinking_level: 'low' },
              store: false,
            }),
            6000,
            'Google Search grounding'
          );
          modelLabel = 'gemini-4-hydrogen + Google Search';
        } catch (groundedErr: unknown) {
          const parsed = extractGeminiError(groundedErr);
          if (parsed.isQuota) {
            searchGroundingCooldownUntil = Date.now() + SEARCH_GROUNDING_COOLDOWN_MS;
          }
          // If live Google Search grounding hits 429 quota or 503/timeout, fall back cleanly to standard Gemini knowledge
          if (parsed.isQuota || parsed.isTransient) {
            groundingUnavailable = true;
          } else {
            throw groundedErr;
          }
        }
      }

      if (!interaction) {
        const fallbackPrompt = `Answer this Indian personal finance benchmark question concisely in Markdown bullet points (under 240 words) and relate it to an average monthly household spend of ₹${formattedSpend}: ${query}`;
        const fallbackSystemInstruction =
          'You are an Indian personal finance researcher. Provide clear, practical Indian banking benchmarks, RBI policy context, and tax/savings comparisons in crisp Markdown bullet points under 240 words. Clearly note that live web search was unavailable so rates should be cross-checked with the bank/RBI.';

        const standard = await runWithModelFallback(
          () =>
            ai.interactions.create({
              model: 'gemini-3.5-flash-lite',
              input: fallbackPrompt,
              system_instruction: fallbackSystemInstruction,
              store: false,
            }),
          () =>
            ai.interactions.create({
              model: 'gemini-4-hydrogen',
              input: fallbackPrompt,
              system_instruction: fallbackSystemInstruction,
              generation_config: { thinking_level: 'low' },
              store: false,
            }),
          20000,
          25000
        );
        interaction = standard.result;
        modelLabel = standard.usedFallback
          ? 'gemini-4-hydrogen (Standard Knowledge)'
          : 'gemini-3.5-flash-lite (Standard Knowledge)';
      }

      const sourcesByUrl = new Map<string, { title: string; uri: string }>();
      for (const step of interaction?.steps ?? []) {
        if (step?.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block?.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann?.type === 'url_citation' && ann.url && !sourcesByUrl.has(ann.url)) {
                  sourcesByUrl.set(ann.url, {
                    title: ann.title || ann.url,
                    uri: ann.url,
                  });
                }
              }
            }
          }
        }
      }

      res.json({
        model: modelLabel,
        groundingUnavailable,
        answer: interaction?.output_text || 'No benchmark analysis returned.',
        sources: Array.from(sourcesByUrl.values()),
      });
    } catch (error: unknown) {
      const parsed = extractGeminiError(error);
      console.error('POST /api/ai/market-benchmarks error:', parsed.status, parsed.message);
      res.status(parsed.status).json({ error: parsed.message });
    }
  });

  // Fast Gemini 3.1 Flash-Lite Auto-Categorizer for merchant descriptions
  app.post('/api/ai/categorise', async (req, res) => {
    try {
      const description = String(req.body?.description || '').trim().slice(0, 160);
      if (description.length < 2) {
        return res.status(400).json({ error: 'Provide a merchant description to categorise.' });
      }

      const ai = getGeminiClient();
      const response = await runWithGeminiRetry(
        () =>
          ai.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            contents: `Classify this Indian personal finance transaction description into exactly one of these categories: ${EXPENSE_CATEGORIES.join(
              ', '
            )}.\nDescription: "${description}"`,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  category: {
                    type: Type.STRING,
                    description: `Must be exactly one of: ${EXPENSE_CATEGORIES.join(', ')}`,
                  },
                  confidence: {
                    type: Type.NUMBER,
                    description: 'Confidence score from 0 to 1',
                  },
                  rationale: {
                    type: Type.STRING,
                    description: 'Short 1-sentence reason',
                  },
                },
                required: ['category', 'confidence', 'rationale'],
              },
            },
          }),
        2,
        400
      );

      const parsed = JSON.parse((response.text || '{}').trim());
      const category = isValidCategory(parsed.category)
        ? parsed.category
        : categoriseDescription(description);

      res.json({
        category,
        confidence: Number(parsed.confidence || 0.9),
        rationale: String(parsed.rationale || 'Classified by merchant pattern.'),
      });
    } catch (error: unknown) {
      const parsed = extractGeminiError(error);
      console.error('POST /api/ai/categorise error:', parsed.status, parsed.message);
      res.status(parsed.status).json({ error: parsed.message });
    }
  });

  // Multi-turn Gemini Financial Advisor Chat with role-specific system instructions
  app.post('/api/ai/chat', async (req, res) => {
    try {
      const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
      const roleId = String(req.body?.roleId || 'budget_coach');
      const financialContext = req.body?.financialContext ?? {};

      const filteredMessages = rawMessages
        .filter(
          (m: any) =>
            m &&
            (m.role === 'user' || m.role === 'model') &&
            typeof m.text === 'string' &&
            m.text.trim().length > 0
        )
        .slice(-20)
        .map((m: any) => ({
          role: m.role as 'user' | 'model',
          text: m.text.trim().slice(0, 1500),
        }));

      // Normalize turns: drop any leading model message and merge consecutive same-role messages
      const normalizedMessages: Array<{ role: 'user' | 'model'; text: string }> = [];
      for (const msg of filteredMessages) {
        if (normalizedMessages.length === 0 && msg.role !== 'user') continue;
        const prev = normalizedMessages[normalizedMessages.length - 1];
        if (prev && prev.role === msg.role) {
          prev.text = `${prev.text}\n${msg.text}`;
        } else {
          normalizedMessages.push({ ...msg });
        }
      }

      if (
        normalizedMessages.length === 0 ||
        normalizedMessages[normalizedMessages.length - 1].role !== 'user'
      ) {
        return res.status(400).json({ error: 'A non-empty user message is required.' });
      }

      const roleInstructions: Record<string, string> = {
        budget_coach:
          'You are a pragmatic Indian Personal Budget Coach. Help the user curb category overruns, apply 50/30/20 rupee discipline, and hit monthly ceilings without unrealistic deprivation.',
        tax_planner:
          'You are an Indian Retail Tax & Savings Strategist. Advise on emergency fund sizing, SIP allocation, FD vs liquid funds, and Indian tax deductions (New vs Old Regime, 80C/80D) tailored to the user’s INR spend.',
        expense_auditor:
          'You are a Forensic Personal Expense Auditor. Spot recurring subscription leakage, seasonal spending spikes, refund recovery gaps, and linear regression spend drift with crisp quantitative precision.',
      };

      const personaPrompt = roleInstructions[roleId] || roleInstructions.budget_coach;
      const systemInstruction = [
        personaPrompt,
        'Always format currency in Indian Rupees (e.g., ₹1,24,500), be concise (under 220 words unless asked for a detailed plan), and ground advice in the live financial snapshot below.',
        `Live Financial Context JSON: ${JSON.stringify(financialContext).slice(0, 3000)}`,
      ].join('\n');

      const latestMessage = normalizedMessages[normalizedMessages.length - 1].text;
      const history = normalizedMessages.slice(0, -1).map((m) => ({
        role: m.role,
        parts: [{ text: m.text }],
      }));

      const ai = getGeminiClient();
      const { result: response, usedFallback } = await runWithModelFallback(
        async () => {
          const chat = ai.chats.create({
            model: 'gemini-4-hydrogen',
            history,
            config: {
              systemInstruction,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.LOW,
              },
            },
          });
          return chat.sendMessage({ message: latestMessage });
        },
        async () => {
          const chat = ai.chats.create({
            model: 'gemini-3.5-flash-lite',
            history,
            config: { systemInstruction },
          });
          return chat.sendMessage({ message: latestMessage });
        },
        12000,
        25000
      );

      res.json({
        model: usedFallback ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen',
        reply: response.text || 'I could not generate a response for that question.',
      });
    } catch (error: unknown) {
      const parsed = extractGeminiError(error);
      console.error('POST /api/ai/chat error:', parsed.status, parsed.message);
      res.status(parsed.status).json({ error: parsed.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ruppes_Budget_Tracker server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

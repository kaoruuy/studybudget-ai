import express from "express";
import path from "path";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { Prisma } from "./src/generated/prisma/client.ts";
import { prisma } from "./src/db/prisma.ts";
import { requireAuth, AuthRequest } from "./src/middleware/auth.ts";

const app = express();
const port = Number(process.env.PORT) || 3000;
const supportedCurrencies = ["USD", "JPY"] as const;
const currencySchema = z.enum(supportedCurrencies);
const transactionTypeSchema = z.enum(["expense", "income"]);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const monthSchema = z.string().regex(/^\d{4}-\d{2}$/);
const positiveAmountSchema = z.coerce.number().positive().finite();

app.use(express.json({ limit: "1mb" }));

const aiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_request, file, callback) => {
    callback(null, file.mimetype === "application/pdf");
  },
});

const transactionInputSchema = z.object({
  type: transactionTypeSchema,
  amount: positiveAmountSchema,
  currency: currencySchema.default("USD"),
  categoryId: z.coerce.number().int().positive(),
  title: z.string().trim().min(1).max(160),
  memo: z.string().trim().max(1000).optional().nullable(),
  date: dateSchema,
});

const budgetInputSchema = z.object({
  categoryId: z.coerce.number().int().positive(),
  month: monthSchema,
  amount: positiveAmountSchema,
  currency: currencySchema.default("USD"),
});

const simulationInputSchema = z.object({
  currentBalance: z.coerce.number().nonnegative().finite(),
  goal: z.string().trim().min(1).max(1000),
  targetDate: dateSchema,
  plannedExpense: z.coerce.number().nonnegative().finite().default(0),
});

function getGeminiClient() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY environment variable is required.");
  }
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
}

function geminiModel() {
  return process.env.GEMINI_MODEL || "gemini-2.5-flash";
}

function asDate(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

function dateText(value: Date) {
  return value.toISOString().slice(0, 10);
}

function decimalNumber(value: Prisma.Decimal) {
  return Number(value.toString());
}

function serializeTransaction(transaction: any) {
  return {
    ...transaction,
    amount: decimalNumber(transaction.amount),
    exchangeRate: decimalNumber(transaction.exchangeRate),
    baseAmount: decimalNumber(transaction.baseAmount),
    date: dateText(transaction.date),
    categoryName: transaction.category?.name,
    category: undefined,
  };
}

function serializeBudget(budget: any) {
  return {
    ...budget,
    amount: decimalNumber(budget.amount),
    exchangeRate: decimalNumber(budget.exchangeRate),
    baseAmount: decimalNumber(budget.baseAmount),
    categoryName: budget.category?.name,
    category: undefined,
  };
}

async function getExchangeRate(base: "USD" | "JPY", quote: "USD" | "JPY", requestedDate = new Date()) {
  if (base === quote) return 1;

  const rateDate = asDate(dateText(requestedDate));
  const exact = await prisma.exchangeRate.findUnique({
    where: { base_quote_rateDate: { base, quote, rateDate } },
  });
  if (exact) return decimalNumber(exact.rate);

  try {
    const response = await fetch(`https://api.frankfurter.app/${dateText(rateDate)}?from=${base}&to=${quote}`);
    if (!response.ok) throw new Error(`Exchange rate API returned ${response.status}`);
    const payload = await response.json() as { date?: string; rates?: Record<string, number> };
    const rate = payload.rates?.[quote];
    if (!rate || !Number.isFinite(rate)) throw new Error("Exchange rate API returned no usable rate");
    const actualDate = asDate(payload.date || dateText(rateDate));
    await prisma.exchangeRate.upsert({
      where: { base_quote_rateDate: { base, quote, rateDate: actualDate } },
      update: { rate },
      create: { base, quote, rate, rateDate: actualDate },
    });
    return rate;
  } catch (error) {
    const fallback = await prisma.exchangeRate.findFirst({
      where: { base, quote },
      orderBy: { rateDate: "desc" },
    });
    if (fallback) return decimalNumber(fallback.rate);
    throw new Error(`Exchange rate unavailable for ${base}/${quote}`, { cause: error });
  }
}

async function conversion(amount: number, currency: "USD" | "JPY", baseCurrency: "USD" | "JPY", date = new Date()) {
  const exchangeRate = await getExchangeRate(currency, baseCurrency, date);
  return {
    exchangeRate,
    baseAmount: Math.round(amount * exchangeRate * 100) / 100,
  };
}

async function requireCategory(categoryId: number) {
  const category = await prisma.category.findUnique({ where: { id: categoryId } });
  if (!category) throw new Error("CATEGORY_NOT_FOUND");
  return category;
}

function parseAiJson(text: string | undefined) {
  return JSON.parse((text || "{}").trim());
}

app.get("/api/health", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    response.json({ status: "ok", database: "connected", time: new Date().toISOString() });
  } catch {
    response.status(503).json({ status: "degraded", database: "unavailable", time: new Date().toISOString() });
  }
});

app.get("/api/categories", async (_request, response) => {
  response.json(await prisma.category.findMany({ orderBy: { id: "asc" } }));
});

app.get("/api/me", requireAuth, async (request: AuthRequest, response) => {
  response.json(request.dbUser);
});

app.patch("/api/me", requireAuth, async (request: AuthRequest, response) => {
  const parsed = z.object({ baseCurrency: currencySchema }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid base currency" });
  try {
    const [transactions, budgets] = await Promise.all([
      prisma.transaction.findMany({ where: { userId: request.dbUser!.id } }),
      prisma.budget.findMany({ where: { userId: request.dbUser!.id } }),
    ]);
    const transactionUpdates = await Promise.all(transactions.map(async (item) => ({
      id: item.id,
      ...(await conversion(decimalNumber(item.amount), item.currency, parsed.data.baseCurrency, item.date)),
    })));
    const budgetUpdates = await Promise.all(budgets.map(async (item) => ({
      id: item.id,
      ...(await conversion(decimalNumber(item.amount), item.currency, parsed.data.baseCurrency)),
    })));
    const operations = [
      ...transactionUpdates.map((item) => prisma.transaction.update({ where: { id: item.id }, data: { baseCurrency: parsed.data.baseCurrency, exchangeRate: item.exchangeRate, baseAmount: item.baseAmount } })),
      ...budgetUpdates.map((item) => prisma.budget.update({ where: { id: item.id }, data: { baseCurrency: parsed.data.baseCurrency, exchangeRate: item.exchangeRate, baseAmount: item.baseAmount } })),
      prisma.user.update({ where: { id: request.dbUser!.id }, data: { baseCurrency: parsed.data.baseCurrency } }),
    ];
    const results = await prisma.$transaction(operations);
    response.json(results.at(-1));
  } catch (error) {
    response.status(503).json({ error: error instanceof Error ? error.message : "Failed to change base currency" });
  }
});

app.get("/api/transactions", requireAuth, async (request: AuthRequest, response) => {
  const transactions = await prisma.transaction.findMany({
    where: { userId: request.dbUser!.id },
    include: { category: true },
    orderBy: [{ date: "desc" }, { id: "desc" }],
  });
  response.json(transactions.map(serializeTransaction));
});

app.post("/api/transactions", requireAuth, async (request: AuthRequest, response) => {
  const parsed = transactionInputSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid transaction", details: parsed.error.flatten() });
  try {
    await requireCategory(parsed.data.categoryId);
    const date = asDate(parsed.data.date);
    const converted = await conversion(parsed.data.amount, parsed.data.currency, request.dbUser!.baseCurrency, date);
    const transaction = await prisma.transaction.create({
      data: {
        ...parsed.data,
        date,
        memo: parsed.data.memo || null,
        userId: request.dbUser!.id,
        baseCurrency: request.dbUser!.baseCurrency,
        ...converted,
      },
      include: { category: true },
    });
    response.status(201).json(serializeTransaction(transaction));
  } catch (error) {
    response.status(error instanceof Error && error.message === "CATEGORY_NOT_FOUND" ? 400 : 503).json({ error: error instanceof Error ? error.message : "Failed to create transaction" });
  }
});

app.post("/api/transactions/bulk", requireAuth, async (request: AuthRequest, response) => {
  const parsed = z.object({ items: z.array(transactionInputSchema).min(1).max(300) }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid transaction collection", details: parsed.error.flatten() });
  try {
    const data = [];
    for (const item of parsed.data.items) {
      await requireCategory(item.categoryId);
      const date = asDate(item.date);
      data.push({
        ...item,
        date,
        memo: item.memo || null,
        userId: request.dbUser!.id,
        baseCurrency: request.dbUser!.baseCurrency,
        ...(await conversion(item.amount, item.currency, request.dbUser!.baseCurrency, date)),
      });
    }
    const result = await prisma.$transaction(data.map((item) => prisma.transaction.create({ data: item })));
    response.status(201).json({ success: true, count: result.length });
  } catch (error) {
    response.status(503).json({ error: error instanceof Error ? error.message : "Failed to import transactions" });
  }
});

app.put("/api/transactions/:id", requireAuth, async (request: AuthRequest, response) => {
  const id = Number(request.params.id);
  const parsed = transactionInputSchema.safeParse(request.body);
  if (!Number.isInteger(id) || !parsed.success) return response.status(400).json({ error: "Invalid transaction" });
  const existing = await prisma.transaction.findFirst({ where: { id, userId: request.dbUser!.id } });
  if (!existing) return response.status(404).json({ error: "Transaction not found" });
  await requireCategory(parsed.data.categoryId);
  const date = asDate(parsed.data.date);
  const converted = await conversion(parsed.data.amount, parsed.data.currency, request.dbUser!.baseCurrency, date);
  const transaction = await prisma.transaction.update({
    where: { id },
    data: { ...parsed.data, date, memo: parsed.data.memo || null, baseCurrency: request.dbUser!.baseCurrency, ...converted },
    include: { category: true },
  });
  response.json(serializeTransaction(transaction));
});

app.delete("/api/transactions/:id", requireAuth, async (request: AuthRequest, response) => {
  const id = Number(request.params.id);
  const result = await prisma.transaction.deleteMany({ where: { id, userId: request.dbUser!.id } });
  if (!result.count) return response.status(404).json({ error: "Transaction not found" });
  response.json({ success: true });
});

app.get("/api/budgets", requireAuth, async (request: AuthRequest, response) => {
  const budgets = await prisma.budget.findMany({
    where: { userId: request.dbUser!.id },
    include: { category: true },
    orderBy: [{ month: "desc" }, { categoryId: "asc" }],
  });
  response.json(budgets.map(serializeBudget));
});

app.post("/api/budgets", requireAuth, async (request: AuthRequest, response) => {
  const parsed = budgetInputSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid budget", details: parsed.error.flatten() });
  await requireCategory(parsed.data.categoryId);
  const converted = await conversion(parsed.data.amount, parsed.data.currency, request.dbUser!.baseCurrency);
  const budget = await prisma.budget.upsert({
    where: { userId_categoryId_month: { userId: request.dbUser!.id, categoryId: parsed.data.categoryId, month: parsed.data.month } },
    update: { ...parsed.data, baseCurrency: request.dbUser!.baseCurrency, ...converted },
    create: { ...parsed.data, userId: request.dbUser!.id, baseCurrency: request.dbUser!.baseCurrency, ...converted },
    include: { category: true },
  });
  response.json(serializeBudget(budget));
});

app.post("/api/transactions/upload-pdf", requireAuth, aiLimiter, upload.single("file"), async (request: AuthRequest, response) => {
  if (!request.file || request.file.mimetype !== "application/pdf") return response.status(400).json({ error: "A PDF file is required" });
  try {
    const [categories, transactions] = await Promise.all([
      prisma.category.findMany(),
      prisma.transaction.findMany({ where: { userId: request.dbUser!.id }, include: { category: true }, orderBy: { date: "desc" }, take: 300 }),
    ]);
    const prompt = `Extract missing transactions from this statement. Existing transactions: ${JSON.stringify(transactions.map(serializeTransaction))}. Categories: ${JSON.stringify(categories)}. Return JSON {"missingTransactions":[{"date":"YYYY-MM-DD","title":"...","amount":10.5,"currency":"USD","categoryId":1,"categoryName":"Food","type":"expense","memo":""}]}. Use only USD or JPY and valid category IDs.`;
    const ai = getGeminiClient();
    const result = await ai.models.generateContent({
      model: geminiModel(),
      contents: [{ inlineData: { mimeType: "application/pdf", data: request.file.buffer.toString("base64") } }, prompt],
      config: { responseMimeType: "application/json" },
    });
    response.json(parseAiJson(result.text));
  } catch (error) {
    response.status(502).json({ error: error instanceof Error ? error.message : "Failed to analyze PDF" });
  }
});

app.post("/api/ai/classify", requireAuth, aiLimiter, async (request, response) => {
  const parsed = z.object({ title: z.string().trim().min(1).max(160), memo: z.string().max(1000).optional(), amount: z.coerce.number().optional() }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid classification input" });
  try {
    const categories = await prisma.category.findMany();
    const result = await getGeminiClient().models.generateContent({
      model: geminiModel(),
      contents: `Classify this transaction into one category from ${categories.map((item) => item.name).join(", ")}. ${JSON.stringify(parsed.data)}. Return JSON {"category":"Food","reason":"短い日本語の理由"}.`,
      config: { responseMimeType: "application/json" },
    });
    response.json(parseAiJson(result.text));
  } catch {
    response.json({ category: "Other", reason: "自動推定に失敗したためOtherに分類しました。" });
  }
});

async function financialContext(userId: number) {
  const [transactions, budgets] = await Promise.all([
    prisma.transaction.findMany({ where: { userId }, include: { category: true }, orderBy: { date: "desc" }, take: 500 }),
    prisma.budget.findMany({ where: { userId }, include: { category: true }, orderBy: { month: "desc" }, take: 100 }),
  ]);
  return {
    transactions: transactions.map(serializeTransaction),
    budgets: budgets.map(serializeBudget),
  };
}

app.post("/api/ai/analyze", requireAuth, aiLimiter, async (request: AuthRequest, response) => {
  try {
    const context = await financialContext(request.dbUser!.id);
    const result = await getGeminiClient().models.generateContent({
      model: geminiModel(),
      contents: `You are a supportive financial advisor for an international student. All baseAmount values are already converted to ${request.dbUser!.baseCurrency}. Analyze this data: ${JSON.stringify(context)}. Return JSON {"advice":"日本語の助言","savingPoints":["具体案1","具体案2"]}.`,
      config: { responseMimeType: "application/json" },
    });
    response.json(parseAiJson(result.text));
  } catch (error) {
    response.status(502).json({ error: error instanceof Error ? error.message : "Failed to generate analysis" });
  }
});

app.get("/api/simulations", requireAuth, async (request: AuthRequest, response) => {
  const simulations = await prisma.simulation.findMany({ where: { userId: request.dbUser!.id }, orderBy: { createdAt: "desc" }, take: 50 });
  response.json(simulations.map((item) => ({ ...item, currentBalance: decimalNumber(item.currentBalance), plannedExpense: decimalNumber(item.plannedExpense), targetDate: dateText(item.targetDate) })));
});

app.post("/api/ai/simulate", requireAuth, aiLimiter, async (request: AuthRequest, response) => {
  const parsed = simulationInputSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid simulation input", details: parsed.error.flatten() });
  try {
    const context = await financialContext(request.dbUser!.id);
    const today = dateText(new Date());
    const result = await getGeminiClient().models.generateContent({
      model: geminiModel(),
      contents: `Today is ${today}. Simulate monthly finances until ${parsed.data.targetDate}. Base currency is ${request.dbUser!.baseCurrency}. Inputs: ${JSON.stringify(parsed.data)}. History: ${JSON.stringify(context)}. Return JSON {"forecast":[{"month":"YYYY-MM","estimatedBalance":2300}],"feasibility":"Highly feasible","deficitOrSurplus":"surplus of 800","simulationText":"日本語の具体的な説明"}.`,
      config: { responseMimeType: "application/json" },
    });
    const payload = parseAiJson(result.text);
    const saved = await prisma.simulation.create({
      data: { userId: request.dbUser!.id, goal: parsed.data.goal, currentBalance: parsed.data.currentBalance, targetDate: asDate(parsed.data.targetDate), plannedExpense: parsed.data.plannedExpense, baseCurrency: request.dbUser!.baseCurrency, result: payload },
    });
    response.json({ ...payload, simulationId: saved.id, createdAt: saved.createdAt });
  } catch (error) {
    response.status(502).json({ error: error instanceof Error ? error.message : "Failed to run simulation" });
  }
});

app.get("/api/chat-sessions", requireAuth, async (request: AuthRequest, response) => {
  response.json(await prisma.chatSession.findMany({ where: { userId: request.dbUser!.id }, orderBy: { updatedAt: "desc" }, take: 50 }));
});

app.get("/api/chat-sessions/:id/messages", requireAuth, async (request: AuthRequest, response) => {
  const session = await prisma.chatSession.findFirst({ where: { id: Number(request.params.id), userId: request.dbUser!.id }, include: { messages: { orderBy: { createdAt: "asc" } } } });
  if (!session) return response.status(404).json({ error: "Chat session not found" });
  response.json(session.messages);
});

app.post("/api/ai/chat", requireAuth, aiLimiter, async (request: AuthRequest, response) => {
  const parsed = z.object({ message: z.string().trim().min(1).max(4000), sessionId: z.coerce.number().int().positive().optional() }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid chat message" });
  try {
    let session = parsed.data.sessionId
      ? await prisma.chatSession.findFirst({ where: { id: parsed.data.sessionId, userId: request.dbUser!.id } })
      : null;
    if (parsed.data.sessionId && !session) return response.status(404).json({ error: "Chat session not found" });
    if (!session) session = await prisma.chatSession.create({ data: { userId: request.dbUser!.id, title: parsed.data.message.slice(0, 60) } });
    await prisma.chatMessage.create({ data: { sessionId: session.id, role: "user", content: parsed.data.message } });
    const [context, history] = await Promise.all([
      financialContext(request.dbUser!.id),
      prisma.chatMessage.findMany({ where: { sessionId: session.id }, orderBy: { createdAt: "asc" }, take: 30 }),
    ]);
    const chat = getGeminiClient().chats.create({
      model: geminiModel(),
      config: { systemInstruction: `You are StudyBudget AI, a concise and supportive advisor for an international student. Base currency is ${request.dbUser!.baseCurrency}. Financial data: ${JSON.stringify(context)}` },
      history: history.slice(0, -1).map((item) => ({ role: item.role === "user" ? "user" : "model", parts: [{ text: item.content }] })),
    });
    const result = await chat.sendMessage({ message: parsed.data.message });
    const content = result.text || "回答を生成できませんでした。";
    await prisma.$transaction([
      prisma.chatMessage.create({ data: { sessionId: session.id, role: "assistant", content } }),
      prisma.chatSession.update({ where: { id: session.id }, data: { updatedAt: new Date() } }),
    ]);
    response.json({ content, sessionId: session.id });
  } catch (error) {
    response.status(502).json({ error: error instanceof Error ? error.message : "Failed to communicate with AI" });
  }
});

app.use((error: unknown, _request: express.Request, response: express.Response, next: express.NextFunction) => {
  if (error instanceof multer.MulterError) return response.status(400).json({ error: error.code === "LIMIT_FILE_SIZE" ? "PDF must be 10MB or smaller" : error.message });
  if (error) return response.status(500).json({ error: "Unexpected server error" });
  next();
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_request, response) => response.sendFile(path.join(distPath, "index.html")));
  }
  app.listen(port, "0.0.0.0", () => console.log(`StudyBudget AI listening on ${port}`));
}

startServer().catch((error) => {
  console.error("Failed to start server", error);
  process.exit(1);
});

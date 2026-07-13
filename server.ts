import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import * as dotenv from "dotenv";
import { eq, and, desc } from "drizzle-orm";

import { db } from "./src/db/index.ts";
import { categories, transactions, budgets, simulations, chatMessages } from "./src/db/schema.ts";
import { requireAuth, AuthRequest } from "./src/middleware/auth.ts";

// Load environment variables
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// Initialize Gemini SDK safely
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is required.");
  }
  return new GoogleGenAI({ apiKey });
};

// Enable JSON parsing
app.use(express.json());

// API: Check health
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", time: new Date() });
});

// API: Get categories
app.get("/api/categories", async (req, res) => {
  try {
    const cats = await db.select().from(categories);
    res.json(cats);
  } catch (error) {
    console.error("Failed to fetch categories:", error);
    res.status(500).json({ error: "Failed to fetch categories" });
  }
});

// API: Transactions (Protected)
app.get("/api/transactions", requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUserId = req.dbUser!.id;
    const txs = await db.select({
      id: transactions.id,
      userId: transactions.userId,
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      title: transactions.title,
      memo: transactions.memo,
      date: transactions.date,
      createdAt: transactions.createdAt,
    })
    .from(transactions)
    .innerJoin(categories, eq(transactions.categoryId, categories.id))
    .where(eq(transactions.userId, dbUserId))
    .orderBy(desc(transactions.date), desc(transactions.id));

    res.json(txs);
  } catch (error: any) {
    console.error("Failed to fetch transactions:", error);
    res.status(500).json({ error: error.message || "Failed to fetch transactions" });
  }
});

app.post("/api/transactions", requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUserId = req.dbUser!.id;
    const { type, amount, currency, categoryId, title, memo, date } = req.body;

    if (!type || !amount || !categoryId || !title || !date) {
      return res.status(400).json({ error: "Missing required transaction fields" });
    }

    const [newTx] = await db.insert(transactions)
      .values({
        userId: dbUserId,
        type,
        amount: parseFloat(amount),
        currency: currency || "USD",
        categoryId: parseInt(categoryId),
        title,
        memo: memo || null,
        date,
      })
      .returning();

    res.status(201).json(newTx);
  } catch (error: any) {
    console.error("Failed to create transaction:", error);
    res.status(500).json({ error: error.message || "Failed to create transaction" });
  }
});

// Bulk Insert Transactions (Protected)
app.post("/api/transactions/bulk", requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUserId = req.dbUser!.id;
    const { items } = req.body; // Array of transactions

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "Invalid collection. 'items' array required." });
    }

    const insertedTxs = [];
    for (const item of items) {
      const { type, amount, currency, categoryId, title, memo, date } = item;
      if (!type || !amount || !categoryId || !title || !date) {
        continue; // Skip invalid entries
      }
      const [newTx] = await db.insert(transactions)
        .values({
          userId: dbUserId,
          type,
          amount: parseFloat(amount),
          currency: currency || "USD",
          categoryId: parseInt(categoryId),
          title,
          memo: memo || null,
          date,
        })
        .returning();
      insertedTxs.push(newTx);
    }

    res.status(201).json({ success: true, count: insertedTxs.length, data: insertedTxs });
  } catch (error: any) {
    console.error("Failed bulk transaction insert:", error);
    res.status(500).json({ error: error.message || "Failed bulk transactions logging." });
  }
});

// Credit Card Statement PDF parser & gap analyzer endpoint (Protected)
app.post("/api/transactions/upload-pdf", requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUserId = req.dbUser!.id;
    const { pdfBase64 } = req.body;

    if (!pdfBase64) {
      return res.status(400).json({ error: "No PDF data payload found in request." });
    }

    // Clean base64 envelope if frontend sent it with header
    const cleanBase64 = pdfBase64.replace(/^data:application\/pdf;base64,/, "");

    // Fetch existing categories to let AI map correct IDs
    const dbCategories = await db.select().from(categories);

    // Fetch transactions logged by user of the last 6 months (safeguard context size + matches realistic limits)
    const userTxs = await db.select({
      id: transactions.id,
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      categoryName: categories.name,
      title: transactions.title,
      memo: transactions.memo,
      date: transactions.date,
    })
    .from(transactions)
    .innerJoin(categories, eq(transactions.categoryId, categories.id))
    .where(eq(transactions.userId, dbUserId))
    .orderBy(desc(transactions.date))
    .limit(300);

    const ai = getGeminiClient();

    const systemInstruction = `You are a financial credit card statement parser.
Your job is to read user uploaded PDF bank statement (passed in contents inlineData) and perform 2 steps:
1. Extract ALL individual billing transactions (both payment/expense or credits/income) from the PDF statement. Find fields: date, description/title, amount, currency (USD or JPY or others).
2. Compare the extracted billing items with the user's existing database records provided here:
${JSON.stringify(userTxs, null, 2)}

You must identify and filter out transactions that are already recorded. A transaction counts as already recorded if:
- The date matches closely (within +-3 days, as statements might list posting date rather than purchase date)
- The absolute amount matches exactly or very closely (e.g. 18.23)
- The merchant/title has similar keywords (e.g., Starbucks vs STARBUCKS COFFEE)

Only output the MISSING transactions that have NOT been recorded in the user's base records.
For each missing transaction:
- Set "type": "expense" or "income" (statements often have negative amounts or 'CR' suffix representing card payments/reimbursements which are 'income' to the balance, everything else is 'expense').
- Map to the appropriate "categoryId" from this database list of categories. Match categories wisely:
${JSON.stringify(dbCategories, null, 2)}
If none matches perfectly, use the ID for category "Other".
- Also guess an appropriate "categoryName" from the matched category object.

You must return ONLY a valid raw JSON object matching this schema. Never put markdown backticks around the json, just return pure JSON text. JSON:
{
  "missingTransactions": [
    {
      "date": "YYYY-MM-DD",
      "title": "Clean Merchant name (e.g. Starbucks)",
      "amount": 10.50,
      "currency": "USD", // default to USD or matching currency shown in statement
      "categoryId": 1, // must be a number of matching category ID from categories list above
      "categoryName": "Food", // category name matching categoryId
      "type": "expense", // "expense" or "income"
      "memo": "Extract extra details from bill if any"
    }
  ]
}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: [
        {
          inlineData: {
            mimeType: "application/pdf",
            data: cleanBase64
          }
        },
        "Examine credit card statement, recognize all transaction elements and filter against recorded database entries, return the missing gaps list."
      ],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
      }
    });

    const bodyText = response.text || "{}";
    const parsedData = JSON.parse(bodyText.trim());
    res.json(parsedData);
  } catch (error: any) {
    console.error("PDF billing analyzer failed:", error);
    res.status(500).json({ error: error.message || "Failed to process PDF statement with AI." });
  }
});

app.put("/api/transactions/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUserId = req.dbUser!.id;
    const txId = parseInt(req.params.id);
    const { type, amount, currency, categoryId, title, memo, date } = req.body;

    const [updatedTx] = await db.update(transactions)
      .set({
        type,
        amount: parseFloat(amount),
        currency: currency || "USD",
        categoryId: parseInt(categoryId),
        title,
        memo: memo || null,
        date,
        updatedAt: new Date(),
      })
      .where(and(eq(transactions.id, txId), eq(transactions.userId, dbUserId)))
      .returning();

    if (!updatedTx) {
      return res.status(404).json({ error: "Transaction not found or unauthorized" });
    }

    res.json(updatedTx);
  } catch (error: any) {
    console.error("Failed to update transaction:", error);
    res.status(500).json({ error: error.message || "Failed to update transaction" });
  }
});

app.delete("/api/transactions/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUserId = req.dbUser!.id;
    const txId = parseInt(req.params.id);

    const result = await db.delete(transactions)
      .where(and(eq(transactions.id, txId), eq(transactions.userId, dbUserId)))
      .returning();

    if (result.length === 0) {
      return res.status(404).json({ error: "Transaction not found or unauthorized" });
    }

    res.json({ success: true, message: "Transaction deleted successfully" });
  } catch (error: any) {
    console.error("Failed to delete transaction:", error);
    res.status(500).json({ error: error.message || "Failed to delete transaction" });
  }
});

// API: Budgets (Protected)
app.get("/api/budgets", requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUserId = req.dbUser!.id;
    const bdgs = await db.select({
      id: budgets.id,
      userId: budgets.userId,
      categoryId: budgets.categoryId,
      categoryName: categories.name,
      month: budgets.month,
      amount: budgets.amount,
      currency: budgets.currency,
    })
    .from(budgets)
    .innerJoin(categories, eq(budgets.categoryId, categories.id))
    .where(eq(budgets.userId, dbUserId));

    res.json(bdgs);
  } catch (error: any) {
    console.error("Failed to fetch budgets:", error);
    res.status(500).json({ error: error.message || "Failed to fetch budgets" });
  }
});

app.post("/api/budgets", requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUserId = req.dbUser!.id;
    const { categoryId, month, amount, currency } = req.body;

    if (!categoryId || !month || amount === undefined) {
      return res.status(400).json({ error: "Missing required budget fields" });
    }

    // Check if budget already exists for of the user, month and categoryId
    const existing = await db.select()
      .from(budgets)
      .where(and(
        eq(budgets.userId, dbUserId),
        eq(budgets.categoryId, parseInt(categoryId)),
        eq(budgets.month, month)
      ))
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await db.update(budgets)
        .set({
          amount: parseFloat(amount),
          currency: currency || "USD",
          updatedAt: new Date(),
        })
        .where(eq(budgets.id, existing[0].id))
        .returning();
      res.json(updated);
    } else {
      const [inserted] = await db.insert(budgets)
        .values({
          userId: dbUserId,
          categoryId: parseInt(categoryId),
          month,
          amount: parseFloat(amount),
          currency: currency || "USD",
        })
        .returning();
      res.json(inserted);
    }
  } catch (error: any) {
    console.error("Failed to store budget:", error);
    res.status(500).json({ error: error.message || "Failed to store budget" });
  }
});

// AI: Category Classification (Public / Semi-Public)
app.post("/api/ai/classify", async (req, res) => {
  try {
    const { title, memo, amount } = req.body;
    if (!title) {
      return res.status(400).json({ error: "Title is required for category classification" });
    }

    const ai = getGeminiClient();
    const prompt = `You are an assistant that classifies student budget items into one of the following exact categories: Food, Grocery, Transportation, Shopping, Housing, Study, Travel, Entertainment, Other.
    
Transaction details:
Title: "${title}"
Memo: "${memo || ''}"
Amount: "${amount || ''}"

Return ONLY a valid JSON object matching this schema. Write short, friendly reason why in 'reason' field (Japanese is preferred). Do not include any backticks or extra text, just raw JSON.
{
  "category": "One of: Food, Grocery, Transportation, Shopping, Housing, Study, Travel, Entertainment, Other",
  "reason": "Clear short explanation sentence"
}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const textResult = response.text || "{}";
    const data = JSON.parse(textResult.trim());
    res.json(data);
  } catch (error: any) {
    console.error("AI Category Classification failed, falling back:", error);
    res.json({
      category: "Other",
      reason: "自動推定に失敗しました（Otherに分類）。"
    });
  }
});

// AI: Spending Analysis (Protected)
app.post("/api/ai/analyze", requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUserId = req.dbUser!.id;

    // Fetch user context
    const userTxs = await db.select({
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      categoryName: categories.name,
      title: transactions.title,
      memo: transactions.memo,
      date: transactions.date,
    })
    .from(transactions)
    .innerJoin(categories, eq(transactions.categoryId, categories.id))
    .where(eq(transactions.userId, dbUserId));

    const userBudgets = await db.select({
      categoryName: categories.name,
      amount: budgets.amount,
      currency: budgets.currency,
      month: budgets.month,
    })
    .from(budgets)
    .innerJoin(categories, eq(budgets.categoryId, categories.id))
    .where(eq(budgets.userId, dbUserId));

    const ai = getGeminiClient();
    const prompt = `You are a friendly StudyBudget financial advisor for an international student.
Based on the international student's transaction history and monthly budgets, generate spending insights.
The currency used is mostly USD but they might have some other inputs too. Show numbers in a friendly way.

Current transactions:
${JSON.stringify(userTxs, null, 2)}

Current budgets:
${JSON.stringify(userBudgets, null, 2)}

Provide key advice (Japanese or English, warm and constructive) explaining spending habits, pointing out saving tips, Uber habits, subscription repetitions, or category overruns.
Return ONLY a valid JSON object matching this schema. No markdown formatting wraps around the root, just pure JSON:
{
  "advice": "Main advice paragraph in warm customer-friendly Markdown. Highlight numbers or budgets.",
  "savingPoints": [
    "Saving tip 1 (e.g. food habit reduction savings)",
    "Saving tip 2 (e.g. transportation alternative savings)"
  ]
}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const data = JSON.parse(response.text?.trim() || "{}");
    res.json(data);
  } catch (error: any) {
    console.error("AI analysis failed:", error);
    res.status(500).json({ error: error.message || "Failed to generate AI analysis." });
  }
});

// AI: Life Simulation (Protected)
app.post("/api/ai/simulate", requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUserId = req.dbUser!.id;
    const { currentBalance, goal, targetDate, plannedExpense } = req.body;

    if (currentBalance === undefined || !goal || !targetDate) {
      return res.status(400).json({ error: "Missing simulation inputs." });
    }

    const userTxs = await db.select({
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      categoryName: categories.name,
      date: transactions.date,
    })
    .from(transactions)
    .innerJoin(categories, eq(transactions.categoryId, categories.id))
    .where(eq(transactions.userId, dbUserId));

    const ai = getGeminiClient();
    const prompt = `You are a StudyBudget Life Planner for of international student studying abroad.
Simulate their balance monthly from today (June 2026) until target date: ${targetDate}.
Consider:
- Current starting balance: $${currentBalance}
- Goal: "${goal}"
- Extra planned expense: $${plannedExpense || 0}
- Current average monthly expenses and income estimated from historical transactions:
${JSON.stringify(userTxs, null, 2)}

Please return a valid JSON matching this schema:
{
  "forecast": [
    { "month": "YYYY-MM", "estimatedBalance": 2300 }
  ],
  "feasibility": "Highly feasible / Moderately feasible / Challenging",
  "deficitOrSurplus": "surplus of $800 / deficit of $200",
  "simulationText": "Friendly Markdown simulating exactly how their spending rate affects their survival, travel goals, or stay-extension until ${targetDate}. Give concrete numbers."
}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const data = JSON.parse(response.text?.trim() || "{}");
    res.json(data);
  } catch (error: any) {
    console.error("AI simulation failed:", error);
    res.status(500).json({ error: error.message || "Failed to run simulation." });
  }
});

// AI: Chat buddy (Protected)
app.post("/api/ai/chat", requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUserId = req.dbUser!.id;
    const { message, history = [] } = req.body;

    if (!message) {
      return res.status(400).json({ error: "Message is required." });
    }

    // Retrieve user finances to inject as system instructions context
    const userTxs = await db.select({
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      categoryName: categories.name,
      title: transactions.title,
      date: transactions.date,
    })
    .from(transactions)
    .innerJoin(categories, eq(transactions.categoryId, categories.id))
    .where(eq(transactions.userId, dbUserId));

    const userBudgets = await db.select({
      categoryName: categories.name,
      amount: budgets.amount,
      currency: budgets.currency,
    })
    .from(budgets)
    .innerJoin(categories, eq(budgets.categoryId, categories.id))
    .where(eq(budgets.userId, dbUserId));

    const ai = getGeminiClient();

    // Prepare history formatted for the SDK chats.create API
    const formattedHistory = history.map((msg: any) => ({
      role: msg.role === "user" ? "user" : "model",
      parts: [{ text: msg.content }],
    }));

    const systemInstruction = `You are StudyBudget AI, a warm, supportive financial assistant for an international student.
You have access to their real-time financial logs in the system database:

[Historical transactions]
${JSON.stringify(userTxs, null, 2)}

[Target Budgets]
${JSON.stringify(userBudgets, null, 2)}

Your task:
- Answer their budget questions, advise them warmly on reducing expenses (Uber, eating out, grocery saving).
- Be analytical yet supportive. It is challenging being a student abroad! Let's help them survive and succeed.
- Keep comments concise (1-3 short paragraphs max). Bilingual Japanese/English is great depending on their input!`;

    const chatInstance = ai.chats.create({
      model: "gemini-3.5-flash",
      config: {
        systemInstruction,
      },
      history: formattedHistory,
    });

    const response = await chatInstance.sendMessage({ message });
    res.json({ content: response.text });
  } catch (error: any) {
    console.error("AI Chat fail:", error);
    res.status(500).json({ error: error.message || "Failed to communicate with StudyBudget AI." });
  }
});

// Serve Frontend Bundle using Vite / Static files
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    // Vite middleware for development
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`StudyBudget AI server booted successfully on port ${PORT}`);
  });
}

startServer();

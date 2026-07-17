DROP TABLE IF EXISTS "chat_messages", "chat_sessions", "simulations", "exchange_rates", "budgets", "transactions", "categories", "users" CASCADE;
DROP TYPE IF EXISTS "ChatRole", "TransactionType", "Currency" CASCADE;

CREATE TYPE "Currency" AS ENUM ('USD', 'JPY');
CREATE TYPE "TransactionType" AS ENUM ('expense', 'income');
CREATE TYPE "ChatRole" AS ENUM ('user', 'assistant');

CREATE TABLE "users" (
  "id" SERIAL PRIMARY KEY,
  "uid" TEXT NOT NULL UNIQUE,
  "email" TEXT NOT NULL,
  "name" TEXT,
  "baseCurrency" "Currency" NOT NULL DEFAULT 'USD',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "categories" (
  "id" SERIAL PRIMARY KEY,
  "name" TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "transactions" (
  "id" SERIAL PRIMARY KEY,
  "userId" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "type" "TransactionType" NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "currency" "Currency" NOT NULL,
  "exchangeRate" DECIMAL(18,8) NOT NULL,
  "baseAmount" DECIMAL(18,2) NOT NULL,
  "baseCurrency" "Currency" NOT NULL,
  "categoryId" INTEGER NOT NULL REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "title" TEXT NOT NULL,
  "memo" TEXT,
  "date" DATE NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "budgets" (
  "id" SERIAL PRIMARY KEY,
  "userId" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "categoryId" INTEGER NOT NULL REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "month" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "currency" "Currency" NOT NULL,
  "exchangeRate" DECIMAL(18,8) NOT NULL,
  "baseAmount" DECIMAL(18,2) NOT NULL,
  "baseCurrency" "Currency" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "budgets_userId_categoryId_month_key" UNIQUE ("userId", "categoryId", "month")
);

CREATE TABLE "exchange_rates" (
  "id" SERIAL PRIMARY KEY,
  "base" "Currency" NOT NULL,
  "quote" "Currency" NOT NULL,
  "rate" DECIMAL(18,8) NOT NULL,
  "rateDate" DATE NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "exchange_rates_base_quote_rateDate_key" UNIQUE ("base", "quote", "rateDate")
);

CREATE TABLE "simulations" (
  "id" SERIAL PRIMARY KEY,
  "userId" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "goal" TEXT NOT NULL,
  "currentBalance" DECIMAL(18,2) NOT NULL,
  "targetDate" DATE NOT NULL,
  "plannedExpense" DECIMAL(18,2) NOT NULL,
  "baseCurrency" "Currency" NOT NULL,
  "result" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "chat_sessions" (
  "id" SERIAL PRIMARY KEY,
  "userId" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "title" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "chat_messages" (
  "id" SERIAL PRIMARY KEY,
  "sessionId" INTEGER NOT NULL REFERENCES "chat_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "role" "ChatRole" NOT NULL,
  "content" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "transactions_userId_date_idx" ON "transactions"("userId", "date");
CREATE INDEX "exchange_rates_base_quote_rateDate_idx" ON "exchange_rates"("base", "quote", "rateDate");
CREATE INDEX "simulations_userId_createdAt_idx" ON "simulations"("userId", "createdAt");
CREATE INDEX "chat_sessions_userId_updatedAt_idx" ON "chat_sessions"("userId", "updatedAt");
CREATE INDEX "chat_messages_sessionId_createdAt_idx" ON "chat_messages"("sessionId", "createdAt");

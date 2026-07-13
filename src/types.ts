export interface Category {
  id: number;
  name: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface User {
  id: number;
  uid: string;
  email: string;
  name?: string;
}

export interface Transaction {
  id: number;
  userId: number;
  type: 'expense' | 'income';
  amount: number;
  currency: string;
  categoryId: number;
  categoryName?: string; // Derived during select queries
  title: string;
  memo?: string;
  date: string; // YYYY-MM-DD
  createdAt?: string;
}

export interface Budget {
  id: number;
  userId: number;
  categoryId: number;
  categoryName?: string; // Derived during select queries
  month: string; // YYYY-MM
  amount: number;
  currency: string;
}

export interface Simulation {
  id: number;
  userId: number;
  goal: string;
  currentBalance: number;
  targetDate: string; // YYYY-MM-DD
  plannedExpense: number;
  resultText: string;
  createdAt?: string;
}

export interface ChatMessage {
  id: number;
  userId: number;
  role: 'user' | 'assistant';
  content: string;
  createdAt?: string;
}

export interface AIAnalysis {
  advice: string;
  chartsData?: { category: string; value: number }[];
  savingPoints?: string[];
}

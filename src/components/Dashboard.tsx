import React, { useState, useEffect } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell, PieChart, Pie } from 'recharts';
import { Landmark, TrendingDown, Target, Sparkles, LogOut, ChevronRight, AlertTriangle, Lightbulb, Loader2 } from 'lucide-react';
import { Transaction, Budget, Category } from '../types.ts';

interface DashboardProps {
  user: any;
  transactions: Transaction[];
  budgets: Budget[];
  categories: Category[];
  token: string | null;
  onLogout: () => void;
  onTabChange: (tab: string) => void;
}

export default function Dashboard({ user, transactions, budgets, categories, token, onLogout, onTabChange }: DashboardProps) {
  const currentMonthStr = new Date().toISOString().substring(0, 7); // "YYYY-MM"

  const [aiLoading, setAiLoading] = useState(false);
  const [aiAdvice, setAiAdvice] = useState<string | null>(null);
  const [savingPoints, setSavingPoints] = useState<string[]>([]);

  // Fetch AI spending advice on load
  useEffect(() => {
    const fetchAIAdvice = async () => {
      if (transactions.length === 0) return;
      setAiLoading(true);
      try {
        const response = await fetch('/api/ai/analyze', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          }
        });
        if (response.ok) {
          const data = await response.json();
          setAiAdvice(data.advice || "支出傾向を分析しました。削減できるポイントを探ってみましょう。");
          setSavingPoints(data.savingPoints || []);
        }
      } catch (err) {
        console.error("Failed to load advice:", err);
        setAiAdvice("支出アドバイスの自動取得に失敗しました。チャット画面から直接AIに相談してみてください。");
      } finally {
        setAiLoading(false);
      }
    };

    fetchAIAdvice();
  }, [transactions, token]);

  // Aggregate current month values
  const activeMonthTxs = transactions.filter(t => t.date.startsWith(currentMonthStr));
  const activeMonthBudgets = budgets.filter(b => b.month === currentMonthStr);

  // Sum split by currency
  const totalExpenseUSD = activeMonthTxs.filter(t => t.type === 'expense' && t.currency === 'USD').reduce((sum, t) => sum + t.amount, 0);
  const totalExpenseJPY = activeMonthTxs.filter(t => t.type === 'expense' && t.currency === 'JPY').reduce((sum, t) => sum + t.amount, 0);
  
  const totalIncomeUSD = activeMonthTxs.filter(t => t.type === 'income' && t.currency === 'USD').reduce((sum, t) => sum + t.amount, 0);
  const totalIncomeJPY = activeMonthTxs.filter(t => t.type === 'income' && t.currency === 'JPY').reduce((sum, t) => sum + t.amount, 0);

  // Aggregate expenses per category name for charts
  const categoryExpensesMap: Record<string, number> = {};
  activeMonthTxs.filter(t => t.type === 'expense').forEach(tx => {
    const name = tx.categoryName || 'Other';
    // For visual chart unity, let's normalize JPY to USD at an approximate rate of 150 if mixed, but display values comfortably
    const usdEquivalent = tx.currency === 'JPY' ? tx.amount / 150 : tx.amount;
    categoryExpensesMap[name] = (categoryExpensesMap[name] || 0) + usdEquivalent;
  });

  const chartData = Object.entries(categoryExpensesMap).map(([name, val]) => ({
    name,
    amount: parseFloat(val.toFixed(2)),
  }));

  // Budget progress checks
  const budgetWarnings = activeMonthBudgets.map(b => {
    // total spent matching this category in active month (in USD equivalent)
    const spentObj = activeMonthTxs.filter(t => t.type === 'expense' && t.categoryId === b.categoryId);
    const totalSpent = spentObj.reduce((sum, t) => {
      return sum + (t.currency === JPY_CURR_CHECK(b.currency) ? t.amount : t.currency === 'JPY' ? t.amount / 150 : t.amount);
    }, 0);

    const ratio = b.amount > 0 ? (totalSpent / b.amount) * 100 : 0;
    return {
      categoryName: b.categoryName,
      limit: b.amount,
      spent: totalSpent,
      ratio: Math.round(ratio),
      currency: b.currency,
    };
  }).filter(item => item.ratio >= 80);

  function JPY_CURR_CHECK(bCurr: string) {
    return bCurr;
  }

  // Pre-defined category colors
  const COLORS = ['#d97706', '#15803d', '#0369a1', '#6b21a8', '#be123c', '#4d7c0f', '#c2410c', '#86198f', '#475569'];

  return (
    <div className="space-y-8 font-sans text-[#2a2a24]">
      
      {/* 1. Welcoming Top Header Panel */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between p-6 bg-white border border-[#eae6db] rounded-2.5xl shadow-xs gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-[#1e1e1a]">
            ようこそ, <span className="text-[#d97706]">{user.displayName || user.email?.split('@')[0]}</span>さん
          </h2>
          <p className="text-xs text-[#78716c] mt-0.5">
            現在、留学コミュニティ用 StudyBudget AI があなたの財務管理をお手伝いしています。健康な海外生活を送りましょう。
          </p>
        </div>
        
        {/* Logout trigger */}
        <button
          onClick={onLogout}
          className="flex items-center gap-1.5 px-3.5 py-2 border border-[#eae6db] text-xs font-semibold rounded-xl text-[#78716c] hover:text-[#ef4444] hover:bg-[#fff5f5] transition-all"
        >
          <LogOut className="w-3.5 h-3.5" />
          ログアウト
        </button>
      </div>

      {/* 2. Top Cumulative Performance Grid split by currency JPY and USD */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Card A: USD Cumulative */}
        <div className="p-5 bg-white border border-[#eae6db] rounded-2xl shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#78716c] uppercase tracking-wider">USD 支出合計 ($)</span>
            <TrendingDown className="w-4 h-4 text-[#d97706]" />
          </div>
          <div className="text-2xl font-mono font-bold text-[#1e1e1a]">
            ${totalExpenseUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-[#22c55e] font-semibold mt-1">
            収入: ${totalIncomeUSD.toLocaleString()}
          </div>
        </div>

        {/* Card B: JPY Cumulative */}
        <div className="p-5 bg-white border border-[#eae6db] rounded-2xl shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#78716c] uppercase tracking-wider">JPY 支出合計 (円)</span>
            <Landmark className="w-4 h-4 text-[#0284c7]" />
          </div>
          <div className="text-2xl font-mono font-bold text-[#1e1e1a]">
            ¥{totalExpenseJPY.toLocaleString()}
          </div>
          <div className="text-[11px] text-[#22c55e] font-semibold mt-1">
            収入: ¥{totalIncomeJPY.toLocaleString()}
          </div>
        </div>

        {/* Card C: Remaining Monthly budgets against category sums */}
        <div className="p-5 bg-gradient-to-br from-[#faf4e8] to-[#f7eee1] border border-[#ebdcb9] rounded-2xl shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#854d0e] uppercase tracking-wider">今月の残り予算設定枠</span>
            <Target className="w-4 h-4 text-[#b45309]" />
          </div>
          <div className="text-lg font-bold text-[#854d0e] leading-snug">
            {activeMonthBudgets.length > 0 ? (
              <span>設置カテゴリ数: {activeMonthBudgets.length}件</span>
            ) : (
              <span className="text-sm font-medium">予算未設定。節約のため設定してみましょう。</span>
            )}
          </div>
          <button
            onClick={() => onTabChange('budgets')}
            className="text-[10px] text-[#b45309] font-bold flex items-center gap-0.5 mt-2.5 hover:underline"
          >
            予算表を開く <ChevronRight className="w-3 h-3" />
          </button>
        </div>

      </div>

      {/* 3. Central Block: AI Advices & Chart Breakdowns side by side */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* AI automated analyses advisory (Left / 7 cols) */}
        <div className="lg:col-span-7 bg-white border border-[#eae6db] rounded-2.5xl p-6 shadow-sm flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-[#faf8f4] pb-3 mb-1">
              <div className="p-1.5 bg-[#fdf2e9] rounded-lg">
                <Sparkles className="w-4.5 h-4.5 text-[#d97706]" />
              </div>
              <h3 className="font-display font-bold text-base text-[#1e1e1a]">
                AI家計評価アドバイザー
              </h3>
            </div>

            {aiLoading ? (
              <div className="py-20 text-center space-y-3">
                <Loader2 className="w-8 h-8 animate-spin text-[#d97706] mx-auto" />
                <p className="text-xs text-[#78716c] font-medium font-sans">
                  今月の外食回数、交通手段、買い物の偏りを計算しています...
                </p>
              </div>
            ) : transactions.length === 0 ? (
              <div className="py-12 text-center text-[#a8a29e] space-y-2">
                <Lightbulb className="w-10 h-10 mx-auto text-[#eae6db]" />
                <p className="text-sm font-medium">まだ取引データが存在しません。</p>
                <p className="text-xs">「家計簿登録」からChipotleやTargetなどの支払いを追加してください！</p>
              </div>
            ) : (
              <div className="space-y-4 font-sans text-xs sm:text-sm">
                {/* Advisor commentary block */}
                <div className="p-4 bg-[#fdfbf7] border border-[#f5ece1] rounded-xl text-stone-700 leading-relaxed italic whitespace-pre-line">
                  {aiAdvice}
                </div>

                {/* Bullets points of specific saving possibilities */}
                {savingPoints.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-[#b45309] uppercase tracking-wider flex items-center gap-1">
                      <Lightbulb className="w-4 h-4 text-[#d97706]" />
                      AIが選部おすすめ節約アクション
                    </h4>
                    <div className="grid grid-cols-1 gap-2">
                      {savingPoints.map((pt, index) => (
                        <div key={index} className="p-3 bg-stone-50 border border-stone-200/50 rounded-lg text-stone-600 flex items-start gap-2 text-xs font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#d97706] shrink-0 mt-1.5"></span>
                          <span>{pt}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Quick Warning limit indicator */}
          {budgetWarnings.length > 0 && (
            <div className="mt-6 p-4 bg-orange-50 border border-orange-100 rounded-xl space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#b45309]">
                <AlertTriangle className="w-4 h-4 text-orange-600 shrink-0" />
                <span>予算警告：超過危険・上限付近のカテゴリ ({budgetWarnings.length}件)</span>
              </div>
              <div className="space-y-1.5">
                {budgetWarnings.map((item, id) => (
                  <div key={id} className="flex justify-between text-xs font-semibold text-stone-700 font-sans">
                    <span>• {item.categoryName}</span>
                    <span className="text-orange-700 font-mono">計{item.ratio}%使用中 ({item.currency === 'USD' ? '$' : '¥'}{item.spent.toLocaleString()} / {item.limit})</span>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>

        {/* Category Expense Graphical Visualization Pie/Bar (Right / 5 cols) */}
        <div className="lg:col-span-5 bg-white border border-[#eae6db] rounded-2.5xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="font-display font-bold text-base text-[#1e1e1a] mb-4 border-b border-[#faf8f4] pb-3">
              カテゴリ別利用比率 (USD等価換算)
            </h3>

            {chartData.length === 0 ? (
              <div className="py-24 text-center text-[#a8a29e]">
                <TrendingDown className="w-10 h-10 mx-auto text-[#eae6db] mb-3" />
                <p className="text-xs font-medium">円/ドルの支出を登録すると、自動でチャート集計されます。</p>
              </div>
            ) : (
              <div className="space-y-6">
                
                {/* Area Charts */}
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <XAxis dataKey="name" tick={{ fontSize: 9 }} stroke="#8c8a82" />
                      <YAxis tick={{ fontSize: 9 }} stroke="#8c8a82" />
                      <Tooltip />
                      <Bar dataKey="amount" name="使用額" radius={[4, 4, 0, 0]}>
                        {chartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {/* Legends list */}
                <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto pr-1">
                  {chartData.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-1.5 text-xs font-sans">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }}></span>
                      <span className="text-石-600 font-medium truncate">{item.name}:</span>
                      <span className="font-mono font-bold text-stone-800">${item.amount.toLocaleString()}</span>
                    </div>
                  ))}
                </div>

              </div>
            )}
          </div>

          <button
            onClick={() => onTabChange('transactions')}
            className="w-full text-center py-2.5 bg-[#faf8f4] hover:bg-[#faf5e6] text-xs font-bold font-sans text-[#d97706] rounded-xl border border-[#eae6db] transition-colors mt-4"
          >
            家計簿をさらに追加・編集する
          </button>
        </div>

      </div>

      {/* 4. Mini list of of recent logs */}
      <div className="bg-white border border-[#eae6db] rounded-2.5xl p-6 shadow-sm">
        <h3 className="font-display font-bold text-base text-[#1e1e1a] mb-4 border-b border-[#faf8f4] pb-3">
          最近の支払い・収入記録
        </h3>

        {transactions.length === 0 ? (
          <p className="text-xs text-[#a8a29e] text-center py-6 font-sans">履歴が登録されていません。</p>
        ) : (
          <div className="space-y-3">
            {transactions.slice(0, 5).map((tx) => (
              <div key={tx.id} className="flex items-center justify-between text-xs py-2.5 border-b border-[#fafaf9] font-sans">
                <div className="flex items-center gap-3">
                  <span className="px-2 py-0.5 bg-stone-100 border border-stone-200 text-stone-600 font-bold rounded-full scale-90">
                    {tx.categoryName}
                  </span>
                  <div>
                    <span className="font-bold text-[#1c1917]">{tx.title}</span>
                    <span className="text-[#a8a29e] ml-2 font-mono text-[10px]">{tx.date}</span>
                  </div>
                </div>
                <span className={`font-mono font-bold ${tx.type === 'expense' ? 'text-[#b45309]' : 'text-[#15803d]'}`}>
                  {tx.type === 'expense' ? '-' : '+'}
                  {tx.currency === 'USD' ? '$' : '¥'}
                  {tx.amount.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
}

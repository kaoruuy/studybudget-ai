import React, { useState } from 'react';
import { Target, Calendar, DollarSign, ListCollapse, Plus, HelpCircle, Save } from 'lucide-react';
import { Budget, Category } from '../types.ts';

interface BudgetSettingsProps {
  budgets: Budget[];
  categories: Category[];
  token: string | null;
  onRefresh: () => void;
  baseCurrency: 'USD' | 'JPY';
}

export default function BudgetSettings({ budgets, categories, token, onRefresh, baseCurrency }: BudgetSettingsProps) {
  const currentMonthStr = new Date().toISOString().substring(0, 7); // "YYYY-MM"
  
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(baseCurrency);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryId || !selectedMonth || !amount) {
      alert('カテゴリ、対象月、および予算額を入力してください。');
      return;
    }

    try {
      const response = await fetch('/api/budgets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          categoryId: parseInt(categoryId),
          month: selectedMonth,
          amount: parseFloat(amount),
          currency
        })
      });

      if (!response.ok) throw new Error('Failed to save budget target');

      setAmount('');
      setStatusMsg('月間予算が正常に保存されました！');
      setTimeout(() => setStatusMsg(null), 3000);
      onRefresh();
    } catch (err: any) {
      alert(err.message || '予算の設定に失敗しました。');
    }
  };

  // Filter budgets belonging to the selected month
  const activeMonthBudgets = budgets.filter(b => b.month === selectedMonth);

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-8 font-sans text-[#2a2a24]">
      
      {/* 1. Register Budget */}
      <div className="md:col-span-5 bg-white border border-[#eae6db] rounded-2xl p-6 shadow-sm h-fit">
        <div className="flex items-center gap-2 mb-4 border-b border-[#faf8f4] pb-3">
          <div className="p-1.5 bg-[#fef3c7] rounded-lg">
            <Target className="w-4 h-4 text-[#d97706]" />
          </div>
          <h2 className="font-display font-bold text-lg text-[#1e1e1a]">
            月次目標予算の設定
          </h2>
        </div>

        <form onSubmit={handleSaveBudget} className="space-y-4">
          
          <div>
            <label className="block text-xs font-semibold text-[#57534e] mb-1">対象月 *</label>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full bg-[#fafaf9] border border-[#d8d4c7] rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-[#d97706]"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#57534e] mb-1">予算設定カテゴリ *</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full bg-[#fafaf9] border border-[#d8d4c7] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[#d97706]"
              required
            >
              <option value="">-- カテゴリを選択 --</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#57534e] mb-1">予算上限額 *</label>
              <div className="relative">
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="300"
                  className="w-full bg-[#fafaf9] border border-[#d8d4c7] rounded-lg pl-7 pr-3 py-2 text-sm font-mono focus:outline-none"
                  required
                />
                <div className="absolute left-2.5 top-2.5 text-[#a8a29e] font-mono text-xs font-semibold">
                  {currency === 'USD' ? '$' : '¥'}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#57534e] mb-1">基準通貨</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as 'USD' | 'JPY')}
                className="w-full bg-[#fafaf9] border border-[#d8d4c7] rounded-lg px-3 py-2 text-sm focus:outline-none"
              >
                <option value="USD">USD ($)</option>
                <option value="JPY">JPY (¥)</option>
              </select>
            </div>
          </div>

          {statusMsg && (
            <div className="text-xs text-emerald-600 bg-emerald-50 border border-emerald-100 p-2.5 rounded-lg flex items-center gap-1.5 font-medium">
              <span>{statusMsg}</span>
            </div>
          )}

          <button
            type="submit"
            className="w-full py-2.5 px-4 bg-[#d97706] hover:bg-[#b45309] text-white font-bold rounded-xl text-xs tracking-wide transition-colors flex items-center justify-center gap-2 shadow-sm"
          >
            <Save className="w-4 h-4" />
            予算価格を保存する
          </button>
        </form>
      </div>

      {/* 2. List of budgets for selected month */}
      <div className="md:col-span-7 bg-white border border-[#eae6db] rounded-2xl p-6 shadow-sm">
        
        <div className="flex items-center justify-between border-b border-[#faf8f4] pb-4 mb-4">
          <div>
            <h2 className="font-display font-bold text-lg text-[#1e1e1a]">
              設済カテゴリ予算 ({selectedMonth})
            </h2>
            <p className="text-xs text-[#78716c] mt-0.5 font-sans">
              この月に対して設定されている予算枠のリストです
            </p>
          </div>
          <div className="flex items-center gap-2 bg-[#faf9f6] border border-[#d8d4c7] px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold text-[#57534e]">
            <Calendar className="w-3.5 h-3.5 text-[#d97706]" />
            {selectedMonth}
          </div>
        </div>

        {activeMonthBudgets.length === 0 ? (
          <div className="py-12 text-center text-[#a8a29e]">
            <Target className="w-9 h-9 mx-auto text-[#e3dac9] mb-3" />
            <p className="text-sm font-medium">この月に設定された予算がありません。</p>
            <p className="text-xs mt-1">左側のフォームから予算額を割り当ててみましょう。</p>
          </div>
        ) : (
          <div className="space-y-4">
            {activeMonthBudgets.map((budget) => (
              <div key={budget.id} className="p-4 bg-[#fffdfa] border border-[#eae6db] rounded-xl">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-bold text-[#1c1917] flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 bg-[#d97706] rounded-full shrink-0 inline-block"></span>
                    {budget.categoryName}
                  </span>
                  <div className="text-sm font-mono font-bold text-[#d97706]">
                    {budget.currency === 'USD' ? '$' : '¥'}
                    {budget.amount.toLocaleString()}
                  </div>
                </div>

                <div className="w-full bg-[#f5efe1] h-2 rounded-full overflow-hidden">
                  <div className="bg-[#d97706] h-full rounded-full w-full" />
                </div>
                <div className="text-[10px] text-[#78716c] mt-1.5 font-sans flex justify-between">
                  <span>進行率：計100%基準</span>
                  <span>上限 {budget.currency === 'USD' ? '$' : '¥'}{budget.amount.toLocaleString()}まで</span>
                </div>
              </div>
            ))}
          </div>
        )}

      </div>
      
    </div>
  );
}

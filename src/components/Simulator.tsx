import React, { useEffect, useState } from 'react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { TrendingUp, Award, Calendar, DollarSign, Sparkles, HelpCircle, Loader2 } from 'lucide-react';
import { Simulation } from '../types.ts';

interface SimulatorProps {
  token: string | null;
  baseCurrency: 'USD' | 'JPY';
}

export default function Simulator({ token, baseCurrency }: SimulatorProps) {
  const [balance, setBalance] = useState('2500');
  const [goal, setGoal] = useState('9月末まで滞在維持し、8月に3日間のニューヨーク旅行をしたい');
  const [targetDate, setTargetDate] = useState('2026-09-30');
  const [plannedExpense, setPlannedExpense] = useState('800');

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [history, setHistory] = useState<any[]>([]);

  const loadHistory = async () => {
    const response = await fetch('/api/simulations', { headers: { Authorization: `Bearer ${token}` } });
    if (response.ok) setHistory(await response.json());
  };

  useEffect(() => { if (token) void loadHistory(); }, [token]);

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!balance || !goal || !targetDate) {
      alert('必要項目をすべて入力してください。');
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const response = await fetch('/api/ai/simulate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          currentBalance: parseFloat(balance),
          goal,
          targetDate,
          plannedExpense: parseFloat(plannedExpense) || 0,
        })
      });

      if (!response.ok) throw new Error('Simulation calculation failed');
      const data = await response.json();
      setResult(data);
      void loadHistory();
    } catch (err: any) {
      alert(err.message || 'シミュレーションに失敗しました。');
    } finally {
      setLoading(false);
    }
  };

  const getFeasibilityBadge = (val: string) => {
    if (!val) return null;
    const lower = val.toLowerCase();
    if (lower.includes('highly') || lower.includes('高')) {
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    }
    if (lower.includes('moderate') || lower.includes('普通') || lower.includes('中')) {
      return 'bg-amber-100 text-amber-800 border-amber-200';
    }
    return 'bg-rose-100 text-rose-800 border-rose-200';
  };

  return (
    <div className="font-sans text-[#2a2a24] space-y-8">
      
      {/* Description Top Panel */}
      <div className="bg-[#fffdf9] border border-[#eae6db] p-5 rounded-2xl">
        <h2 className="font-display font-bold text-xl text-[#1e1e1a] flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-[#d97706]" />
          人生・目標支出サバイバルシミュレーション
        </h2>
        <p className="text-xs text-[#78716c] mt-1 Leading-relaxed">
          「滞在を半年延長したい」「卒業旅行に出かけたい」などの目標と資金を入力すると、
          過去の支出傾向（レストラン、Uber、固定生活費など）を加味して将来の月間残高を数理シミュレーション。実現度と削減案をAIが提示します。
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Input Parameters Form (Left) */}
        <div className="lg:col-span-4 bg-white border border-[#eae6db] rounded-2xl p-6 shadow-sm h-fit">
          <h3 className="font-display font-semibold text-base text-[#1e1e1a] mb-4 border-b border-[#faf8f4] pb-2">
            シミュレーション設定
          </h3>
          
          <form onSubmit={handleSimulate} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#57534e] mb-1">現在の保有残高 ({baseCurrency}) *</label>
              <div className="relative">
                <input
                  type="number"
                  value={balance}
                  onChange={(e) => setBalance(e.target.value)}
                  placeholder="2500"
                  className="w-full bg-[#fafaf9] border border-[#d8d4c7] rounded-lg pl-7 pr-3 py-2 text-sm font-mono focus:outline-none"
                  required
                />
                <div className="absolute left-2.5 top-2.5 text-[#a8a29e] font-mono text-xs font-semibold">$</div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#57534e] mb-1">設定したい目標・夢 *</label>
              <textarea
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="例：9月末までアメリカでの研究・生活を続けたい。8月にニューヨークに旅行したい"
                className="w-full bg-[#fafaf9] border border-[#d8d4c7] rounded-lg px-3 py-2 text-sm focus:outline-none h-20"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#57534e] mb-1">目標予定日 *</label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full bg-[#fafaf9] border border-[#d8d4c7] rounded-lg px-3 py-2 text-sm font-mono focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#57534e] mb-1">予定している一時的大きな支出 (USD)</label>
              <div className="relative">
                <input
                  type="number"
                  value={plannedExpense}
                  onChange={(e) => setPlannedExpense(e.target.value)}
                  placeholder="800"
                  className="w-full bg-[#fafaf9] border border-[#d8d4c7] rounded-lg pl-7 pr-3 py-2 text-sm font-mono focus:outline-none"
                />
                <div className="absolute left-2.5 top-2.5 text-[#a8a29e] font-mono text-xs font-semibold">$</div>
              </div>
              <p className="text-[10px] text-[#a19e95] mt-1">旅行費や航空券、デポジットなど</p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 bg-[#d97706] hover:bg-[#b45309] disabled:bg-[#fbd38d] text-white font-bold rounded-xl text-xs tracking-wide transition-colors flex items-center justify-center gap-2 shadow-sm"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>AIシミュレーション実行中..</span>
                </>
              ) : (
                <>
                  <TrendingUp className="w-4 h-4" />
                  <span>AIシミュレーションを開始する</span>
                </>
              )}
            </button>
          </form>

        </div>

        {/* Results Output Screen (Right) */}
        <div className="lg:col-span-8 bg-white border border-[#eae6db] rounded-2xl p-6 shadow-sm min-h-[300px] flex flex-col justify-center">
          
          {loading && (
            <div className="text-center py-20 space-y-3">
              <Loader2 className="w-10 h-10 animate-spin text-[#d97706] mx-auto" />
              <p className="text-sm font-semibold text-[#1e1e1a]">未来の財政サバイバルを計算しています...</p>
              <p className="text-xs text-[#78716c]">過去の食事、交通、買い物などの支払いペースを要約分析中です</p>
            </div>
          )}

          {!loading && !result && (
            <div className="text-center py-20 text-[#a8a29e]">
              <TrendingUp className="w-12 h-12 mx-auto text-[#e3dac9] mb-3" />
              <p className="text-sm font-medium">条件を設定して「AIシミュレーションを開始する」をクリックしてください。</p>
              <p className="text-xs mt-1">あなたの目標金額と生活水準に応じた将来残高をシミュレートします。</p>
            </div>
          )}

          {!loading && result && (
            <div className="space-y-6">
              
              {/* Top Overview Badges */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                
                <div className="p-4 bg-amber-50/50 border border-amber-100 rounded-xl">
                  <div className="text-xs text-[#78716c] font-semibold mb-1">目標実現可能性</div>
                  <span className={`inline-block text-xs font-bold px-2.5 py-1 rounded-full border ${getFeasibilityBadge(result.feasibility)}`}>
                    {result.feasibility || '分析中'}
                  </span>
                </div>

                <div className="p-4 bg-orange-50/50 border border-orange-100 rounded-xl">
                  <div className="text-xs text-[#78716c] font-semibold mb-1">過不足の見込み</div>
                  <div className="text-sm font-bold font-mono text-orange-850">
                    {result.deficitOrSurplus || '$0'}
                  </div>
                </div>

                <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-xl">
                  <div className="text-xs text-[#78716c] font-semibold mb-1">ターゲット月</div>
                  <div className="text-sm font-bold font-mono text-[#15803d]">
                    {targetDate}
                  </div>
                </div>

              </div>

              {/* Chart Projections */}
              {result.forecast && result.forecast.length > 0 && (
                <div className="p-4 bg-[#faf9f6] border border-[#f0ede4] rounded-xl">
                  <h4 className="text-xs font-bold text-[#57534e] mb-3 uppercase tracking-wider">
                    シミュレートされた残高推移 (USD)
                  </h4>
                  <div className="h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={result.forecast} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                        <defs>
                          <linearGradient id="colorBalance" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#d97706" stopOpacity={0.2}/>
                            <stop offset="95%" stopColor="#d97706" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e2d9" />
                        <XAxis dataKey="month" tick={{ fontSize: 10 }} stroke="#8c8a82" />
                        <YAxis tick={{ fontSize: 10 }} stroke="#8c8a82" />
                        <Tooltip />
                        <Area type="monotone" dataKey="estimatedBalance" name="予想残高" stroke="#d97706" strokeWidth={2} fillOpacity={1} fill="url(#colorBalance)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* AI Written Feedback */}
              <div className="p-5 bg-white border border-[#eae6db] rounded-xl space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#d97706] uppercase tracking-wider">
                  <Sparkles className="w-4 h-4" />
                  <span>AIからの詳細なライフプラン・節約アドバイス</span>
                </div>
                <div className="text-sm leading-relaxed text-[#44403c] whitespace-pre-line font-sans prose prose-neutral">
                  {result.simulationText}
                </div>
              </div>

            </div>
          )}

        </div>

      </div>

      {history.length > 0 && (
        <div className="bg-white border border-[#eae6db] rounded-2xl p-5">
          <h3 className="font-bold text-sm mb-3">保存済みシミュレーション</h3>
          <div className="space-y-2">
            {history.slice(0, 5).map((item) => (
              <button
                key={item.id}
                onClick={() => setResult(item.result)}
                className="w-full text-left p-3 rounded-xl border border-[#f0ede4] hover:bg-[#fffbeb]"
              >
                <div className="text-xs font-bold">{item.goal}</div>
                <div className="text-[10px] text-[#78716c]">目標日 {item.targetDate}・{new Date(item.createdAt).toLocaleString()}</div>
              </button>
            ))}
          </div>
        </div>
      )}

    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { 
  GraduationCap, 
  Sparkles, 
  LayoutDashboard, 
  Receipt, 
  Target, 
  TrendingUp, 
  MessageSquare,
  Loader2,
  Landmark
} from 'lucide-react';

import { auth } from './lib/firebase.ts';
import { Transaction, Budget, Category, User } from './types.ts';
import Login from './components/Login.tsx';
import Dashboard from './components/Dashboard.tsx';
import Transactions from './components/Transactions.tsx';
import BudgetSettings from './components/BudgetSettings.tsx';
import Simulator from './components/Simulator.tsx';
import AIChat from './components/AIChat.tsx';

export default function App() {
  // Session states
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  // App data states
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [profile, setProfile] = useState<User | null>(null);
  
  // Navigation
  const [activeTab, setActiveTab] = useState('dashboard'); // 'dashboard', 'transactions', 'budgets', 'simulator', 'chat'

  // Sync auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setAuthChecking(true);
      if (firebaseUser) {
        setUser(firebaseUser);
        try {
          const idToken = await firebaseUser.getIdToken();
          setToken(idToken);
        } catch (error) {
          console.error("Failed to get Firebase token:", error);
        }
      } else {
        setUser(null);
        setToken(null);
      }
      setAuthChecking(false);
    });

    return () => unsubscribe();
  }, []);

  // Fetch base static/seeded categories from backend
  const fetchCategories = async () => {
    try {
      const response = await fetch('/api/categories');
      if (response.ok) {
        const data = await response.json();
        setCategories(data);
      }
    } catch (e) {
      console.error("Failed to fetch default categories:", e);
    }
  };

  // Fetch transactional & budget history for authenticated user
  const fetchUserFinanceData = async () => {
    if (!token) return;
    try {
      const meResponse = await fetch('/api/me', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (meResponse.ok) setProfile(await meResponse.json());

      // Fetch Transactions
      const txResponse = await fetch('/api/transactions', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (txResponse.ok) {
        const txData = await txResponse.json();
        setTransactions(txData);
      }

      // Fetch Budgets
      const bdgResponse = await fetch('/api/budgets', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (bdgResponse.ok) {
        const bdgData = await bdgResponse.json();
        setBudgets(bdgData);
      }
    } catch (err) {
      console.error("Failed to retrieve user financial details:", err);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  useEffect(() => {
    if (token) {
      fetchUserFinanceData();
    } else {
      setTransactions([]);
      setBudgets([]);
      setProfile(null);
    }
  }, [token]);

  // Sign out trigger
  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error("Failed to logout:", err);
    }
  };

  const updateBaseCurrency = async (baseCurrency: 'USD' | 'JPY') => {
    if (!token) return;
    const response = await fetch('/api/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ baseCurrency }),
    });
    if (!response.ok) throw new Error('基準通貨の更新に失敗しました。');
    setProfile(await response.json());
  };

  if (authChecking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#fbf9f4] text-[#2a2a24] font-sans">
        <Loader2 className="w-10 h-10 text-[#d97706] animate-spin mb-4" />
        <p className="text-sm font-semibold tracking-wide">認証セッションを確認しています...</p>
      </div>
    );
  }

  // Not logged in -> Render login screen
  if (!user || !token) {
    return <Login onLoading={setAuthChecking} />;
  }

  return (
    <div className="min-h-screen bg-[#fcfaf5] text-[#2c2a25] pb-16">
      
      {/* 2. Stunning Navigation Header */}
      <header className="sticky top-0 z-50 bg-[#fdfbf7]/90 backdrop-blur-md border-b border-[#eae6db] font-sans">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-16">
            
            {/* Branding Logo */}
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 bg-[#faf5e6] rounded-xl flex items-center justify-center border border-[#e3dac9] shadow-2xs">
                <GraduationCap className="w-5 h-5 text-[#d97706]" />
              </div>
              <div>
                <h1 className="font-display font-black text-base tracking-tight text-[#1c1917] flex items-center gap-1">
                  StudyBudget <span className="text-[#d97706] text-sm">AI</span>
                </h1>
                <p className="text-[9px] text-[#a19e95] font-semibold tracking-wider font-mono">
                  INTERNATIONAL STUDENT FINANCE
                </p>
              </div>
            </div>

            {/* Desktop Navigation Link buttons */}
            <nav className="hidden md:flex items-center gap-1 bg-[#faf8f4] border border-[#f0ede4] rounded-xl p-1 shrink-0">
              
              <button
                onClick={() => setActiveTab('dashboard')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  activeTab === 'dashboard'
                    ? 'bg-[#d97706] text-white shadow-3xs'
                    : 'text-[#7c756d] hover:text-[#2c2a25] hover:bg-[#eae6db]/30'
                }`}
              >
                <LayoutDashboard className="w-4 h-4" />
                ダッシュボード
              </button>

              <button
                onClick={() => setActiveTab('transactions')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  activeTab === 'transactions'
                    ? 'bg-[#d97706] text-white shadow-3xs'
                    : 'text-[#7c756d] hover:text-[#2c2a25] hover:bg-[#eae6db]/30'
                }`}
              >
                <Receipt className="w-4 h-4" />
                家計簿登録
              </button>

              <button
                onClick={() => setActiveTab('budgets')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  activeTab === 'budgets'
                    ? 'bg-[#d97706] text-white shadow-3xs'
                    : 'text-[#7c756d] hover:text-[#2c2a25] hover:bg-[#eae6db]/30'
                }`}
              >
                <Target className="w-4 h-4" />
                予算設定
              </button>

              <button
                onClick={() => setActiveTab('simulator')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  activeTab === 'simulator'
                    ? 'bg-[#d97706] text-white shadow-3xs'
                    : 'text-[#7c756d] hover:text-[#2c2a25] hover:bg-[#eae6db]/30'
                }`}
              >
                <TrendingUp className="w-4 h-4" />
                人生シミュレーション
              </button>

              <button
                onClick={() => setActiveTab('chat')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  activeTab === 'chat'
                    ? 'bg-[#d97706] text-white shadow-3xs'
                    : 'text-[#7c756d] hover:text-[#2c2a25] hover:bg-[#eae6db]/30'
                }`}
              >
                <MessageSquare className="w-4 h-4" />
                AI相談チャット
              </button>

            </nav>

            {/* Micro User Avatar and logout */}
            <div className="flex items-center gap-2">
              <div className="hidden sm:block text-right">
                <div className="text-xs font-bold text-[#1e1e1a]">
                  {user.displayName || user.email?.split('@')[0]}
                </div>
                <div className="text-[9px] text-[#a19e95] font-mono leading-none">
                  {user.email}
                </div>
              </div>
              {user.photoURL ? (
                <img referrerPolicy="no-referrer" src={user.photoURL} alt="Avatar" className="w-8 h-8 rounded-full border border-[#eae6db]" />
              ) : (
                <div className="w-8 h-8 bg-[#d97706]/10 text-[#d97706] text-xs font-mono font-bold rounded-full border border-[#d97706]/20 flex items-center justify-center uppercase">
                  {user.email?.charAt(0)}
                </div>
              )}
            </div>

          </div>
        </div>
      </header>

      {/* 3. Mobile Bottom Navigation Link buttons */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-[#fdfbf4] border-t border-[#eae6db] py-2 px-3 z-50 flex justify-around shadow-lg">
        
        <button
          onClick={() => setActiveTab('dashboard')}
          className={`flex flex-col items-center gap-0.5 text-[9px] font-bold ${
            activeTab === 'dashboard' ? 'text-[#d97706]' : 'text-[#8c8a82]'
          }`}
        >
          <LayoutDashboard className="w-4 h-4" />
          概要
        </button>

        <button
          onClick={() => setActiveTab('transactions')}
          className={`flex flex-col items-center gap-0.5 text-[9px] font-bold ${
            activeTab === 'transactions' ? 'text-[#d97706]' : 'text-[#8c8a82]'
          }`}
        >
          <Receipt className="w-4 h-4" />
          記帳
        </button>

        <button
          onClick={() => setActiveTab('budgets')}
          className={`flex flex-col items-center gap-0.5 text-[9px] font-bold ${
            activeTab === 'budgets' ? 'text-[#d97706]' : 'text-[#8c8a82]'
          }`}
        >
          <Target className="w-4 h-4" />
          予算
        </button>

        <button
          onClick={() => setActiveTab('simulator')}
          className={`flex flex-col items-center gap-0.5 text-[9px] font-bold ${
            activeTab === 'simulator' ? 'text-[#d97706]' : 'text-[#8c8a82]'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          予報
        </button>

        <button
          onClick={() => setActiveTab('chat')}
          className={`flex flex-col items-center gap-0.5 text-[9px] font-bold ${
            activeTab === 'chat' ? 'text-[#d97706]' : 'text-[#8c8a82]'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          チャット
        </button>

      </div>

      {/* 4. Active Main Content Page */}
      <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-8">
        
        {activeTab === 'dashboard' && (
          <Dashboard
            user={user}
            transactions={transactions}
            budgets={budgets}
            categories={categories}
            token={token}
            onLogout={handleLogout}
            onTabChange={setActiveTab}
            baseCurrency={profile?.baseCurrency || 'USD'}
            onBaseCurrencyChange={updateBaseCurrency}
          />
        )}

        {activeTab === 'transactions' && (
          <Transactions
            transactions={transactions}
            categories={categories}
            token={token}
            onRefresh={fetchUserFinanceData}
          />
        )}

        {activeTab === 'budgets' && (
          <BudgetSettings
            budgets={budgets}
            categories={categories}
            token={token}
            onRefresh={fetchUserFinanceData}
            baseCurrency={profile?.baseCurrency || 'USD'}
          />
        )}

        {activeTab === 'simulator' && (
          <Simulator token={token} baseCurrency={profile?.baseCurrency || 'USD'} />
        )}

        {activeTab === 'chat' && (
          <AIChat token={token} />
        )}

      </main>

    </div>
  );
}

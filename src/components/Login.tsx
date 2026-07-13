import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { GraduationCap, Landmark, Sparkles } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase.ts';

interface LoginProps {
  onLoading: (loading: boolean) => void;
}

export default function Login({ onLoading }: LoginProps) {
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    onLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: any) {
      console.error("Firebase Sign In error:", err);
      setError(err.message || "Failed to sign in. Please verify popup permissions.");
    } finally {
      onLoading(false);
    }
  };

  return (
    <div id="login_screen" className="min-h-screen flex items-center justify-center bg-[#fbf9f4] p-4 text-[#2a2a24]">
      <div className="w-full max-w-md bg-white border border-[#eae6db] rounded-3xl p-8 shadow-sm">
        <div className="flex flex-col items-center text-center">
          
          {/* Logo Icon */}
          <div className="w-16 h-16 bg-[#faf5e6] rounded-2xl flex items-center justify-center border border-[#e3dac9] mb-4">
            <GraduationCap className="w-9 h-9 text-[#d97706]" />
          </div>

          <h1 className="font-display text-3xl font-bold tracking-tight text-[#1c1917] mb-2">
            StudyBudget <span className="text-[#d97706]">AI</span>
          </h1>
          <p className="text-sm text-[#78716c] font-sans font-medium uppercase tracking-wider mb-6">
            海外留学生向け家計設計 / ライフプラン
          </p>

          <p className="text-[#57534e] text-sm leading-relaxed mb-8">
            「週に何回外食を減らしたら、8月の旅行へ行ける？」<br />
            日々の留学支出を管理し、AIと生存シミュレーションを始めましょう。
          </p>

          {error && (
            <div className="w-full bg-[#fef2f2] border border-[#fecaca] text-[#ef4444] text-xs p-3 rounded-xl mb-4 text-left">
              {error}
            </div>
          )}

          <button
            onClick={handleGoogleSignIn}
            className="w-full py-3.5 px-4 bg-[#d97706] hover:bg-[#b45309] text-white font-semibold rounded-xl tracking-wide flex items-center justify-center gap-3 transition-colors shadow-sm focus:outline-none focus:ring-2 focus:ring-[#d97706]/30"
          >
            <Landmark className="w-5 h-5" />
            Google アカウントでログイン
          </button>

          <div className="mt-8 flex items-center gap-2 text-xs text-[#a8a29e]">
            <Sparkles className="w-4 h-4 text-[#d97706]" />
            <span>データベース同期 & AI支出シミュレーター稼働中</span>
          </div>

        </div>
      </div>
    </div>
  );
}

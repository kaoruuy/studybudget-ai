import React, { useState, useRef, useEffect } from 'react';
import { Send, Sparkles, GraduationCap, ArrowDown, User, Bot, Loader2 } from 'lucide-react';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface ChatSession {
  id: number;
  title: string;
  updatedAt: string;
}

interface AIChatProps {
  token: string | null;
}

export default function AIChat({ token }: AIChatProps) {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content: 'こんにちは！StudyBudget AIへようこそ。留学生活のお金に関する疑問や悩みがあれば、何でも気軽に相談してくださいね。🤖✨\n\n・「今月どこを削ればいい？」\n・「旅行に行っても大丈夫？」\n・「外食が多すぎる？」\n\nあなたの実際の家計簿データをベースに具体的にアドバイスします！'
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);

  const containerRef = useRef<HTMLDivElement>(null);

  // Auto-scroll chat
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const loadSessions = async () => {
    const response = await fetch('/api/chat-sessions', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (response.ok) setSessions(await response.json());
  };

  useEffect(() => {
    if (token) void loadSessions();
  }, [token]);

  const openSession = async (id: number) => {
    const response = await fetch(`/api/chat-sessions/${id}/messages`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (response.ok) {
      setSessionId(id);
      setMessages(await response.json());
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userMsg = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: userMsg }]);
    setLoading(true);

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          message: userMsg,
          sessionId: sessionId || undefined
        })
      });

      if (!response.ok) throw new Error('Failed to get answer from financial helper');
      const data = await response.json();
      setSessionId(data.sessionId);

      setMessages(prev => [...prev, { role: 'assistant', content: data.content }]);
      void loadSessions();
    } catch (err: any) {
      console.error(err);
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: 'すみません、何らかのエラーが発生しました。時間を置いてから再試行してください。'
      }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 font-sans text-[#2a2a24]">
      
      {/* 2. Chat Area (Center/Right) */}
      <div className="lg:col-span-8 bg-white border border-[#eae6db] rounded-3xl p-5 shadow-sm flex flex-col h-[550px]">
        {/* Chat top info header */}
        <div className="flex items-center gap-2 border-b border-[#faf8f4] pb-3 mb-3">
          <div className="w-10 h-10 bg-[#fffbeb] border border-[#fde68a] rounded-xl flex items-center justify-center">
            <Bot className="w-5 h-5 text-[#d97706]" />
          </div>
          <div>
            <h3 className="font-display font-bold text-sm text-[#1e1e1a]">
              StudyBudget AI 相談バディ
            </h3>
            <p className="text-[10px] text-[#78716c]">
              現在の支出ログ・予算を読み込んで、親身にアドバイスしています
            </p>
          </div>
        </div>

        {/* Message bubble lists */}
        <div
          ref={containerRef}
          className="flex-1 overflow-y-auto space-y-4 pr-1 mb-4 scroll-smooth"
        >
          {messages.map((msg, index) => {
            const isUser = msg.role === 'user';
            return (
              <div key={index} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                <div className={`flex items-start gap-2 max-w-[85%] ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
                  
                  {/* Avatar */}
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center border shrink-0 ${
                    isUser ? 'bg-[#d97706] text-white border-[#b45309]' : 'bg-[#faf5e6] text-[#b45309] border-[#e3dac9]'
                  }`}>
                    {isUser ? <User className="w-4 h-4" /> : <GraduationCap className="w-4 h-4" />}
                  </div>

                  {/* Body Bubble */}
                  <div className={`p-3.5 rounded-2xl text-xs leading-relaxed whitespace-pre-line border shadow-sm ${
                    isUser
                      ? 'bg-[#d97706] text-white border-[#b45309] rounded-tr-none'
                      : 'bg-[#faf9f6] text-[#2a2a24] border-[#eae6db] rounded-tl-none'
                  }`}>
                    {msg.content}
                  </div>

                </div>
              </div>
            );
          })}

          {loading && (
            <div className="flex justify-start">
              <div className="flex items-start gap-2 max-w-[80%]">
                <div className="w-7 h-7 rounded-lg bg-[#faf5e6] border border-[#e3dac9] flex items-center justify-center text-[#b45309]">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div className="p-3.5 bg-[#faf9f6]/80 text-[#78716c] border border-[#eae6db] rounded-2xl rounded-tl-none flex items-center gap-2 text-xs">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#d97706]" />
                  <span>AIが家計簿を査定して応答を執筆しています...</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Input box form */}
        <form onSubmit={handleSendMessage} className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={loading}
            placeholder="ここに『今月のコーヒー代を削ったらどれくらい貯まる？』など質問を入力してください"
            className="flex-1 bg-[#fafaf9] border border-[#d8d4c7] rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-[#d97706]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="p-3 bg-[#d97706] hover:bg-[#b45309] disabled:bg-[#fbd38d] text-white rounded-xl transition-colors shrink-0 flex items-center justify-center shadow-sm"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* 3. Guide/Quick Suggestions (Left Column in Desktop layout) */}
      <div className="lg:col-span-4 bg-[#fbf9f4] border border-[#eae6db] rounded-3xl p-5 shadow-sm h-fit space-y-4">
        <button
          onClick={() => { setSessionId(null); setMessages([]); }}
          className="w-full p-2.5 bg-[#d97706] text-white rounded-xl text-xs font-bold"
        >
          新しい相談を始める
        </button>
        {sessions.slice(0, 8).map((session) => (
          <button
            key={session.id}
            onClick={() => void openSession(session.id)}
            className="w-full text-left p-2.5 bg-white border border-[#f0ede4] rounded-xl text-xs truncate"
          >
            {session.title}
          </button>
        ))}
        <h4 className="font-display font-bold text-sm text-[#1e1e1a] flex items-center gap-1.5 uppercase tracking-wider">
          <Sparkles className="w-4 h-4 text-[#d97706]" />
          よくある質問例
        </h4>
        <p className="text-xs text-[#57534e] leading-relaxed">
          バディはあなたの本当の支出データ（食費、交通、趣味）や月間予算のアクティビティを把握しています。以下の文章をクリックするとチャットに反映・送信できます。
        </p>

        <div className="space-y-2">
          {[
            '今月の外食費（Food）のペースはどう？削れる場所はある？',
            '8月の旅行予算として800ドル使っても、9月まで生活残高は持ちそう？',
            '日本円(JPY)と米ドル(USD)が混ざってるけど、現在の総合月間支出を教えて。',
            'Uberなどの移動費（Transportation）を先月比で節約するにはどうしたらいい？'
          ].map((prompt, i) => (
            <button
              key={i}
              onClick={() => setInput(prompt)}
              className="w-full text-left p-3 bg-white hover:bg-[#fffbeb] border border-[#f0ede4] rounded-xl text-xs font-semibold hover:border-[#fbd38d] text-[#44403c] transition-colors shadow-2xs"
            >
              「{prompt}」
            </button>
          ))}
        </div>
      </div>

    </div>
  );
}

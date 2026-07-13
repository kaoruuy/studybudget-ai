import React, { useState, useRef } from 'react';
import { 
  Plus, 
  Trash2, 
  Calendar, 
  FileText, 
  DollarSign, 
  Sparkles, 
  Filter, 
  CheckCircle2, 
  RotateCcw, 
  Edit2,
  Upload,
  UploadCloud,
  Check,
  X,
  AlertCircle,
  Loader2
} from 'lucide-react';
import { Transaction, Category } from '../types.ts';

interface TransactionsProps {
  transactions: Transaction[];
  categories: Category[];
  token: string | null;
  onRefresh: () => void;
}

export default function Transactions({ transactions, categories, token, onRefresh }: TransactionsProps) {
  // Form states
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [categoryId, setCategoryId] = useState('');
  const [memo, setMemo] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [type, setType] = useState<'expense' | 'income'>('expense');

  // UI state
  const [classifying, setClassifying] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [filterType, setFilterType] = useState<string>('');
  const [editingId, setEditingId] = useState<number | null>(null);

  // PDF upload & gap resolution states
  const [pdfAnalyzing, setPdfAnalyzing] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfAnalysisResult, setPdfAnalysisResult] = useState<any[] | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Drag & drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = () => {
    setDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      handlePdfFileSelection(file);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handlePdfFileSelection(e.target.files[0]);
    }
  };

  // Convert PDF file to base64 and analyze
  const handlePdfFileSelection = async (file: File) => {
    if (file.type !== 'application/pdf') {
      setPdfError('アップロードされたファイルはPDFではありません。クレジットカード明細などのPDFファイルを指定してください。');
      return;
    }
    
    setPdfAnalyzing(true);
    setPdfError(null);
    setPdfAnalysisResult(null);

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64Str = reader.result as string;
        const response = await fetch('/api/transactions/upload-pdf', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ pdfBase64: base64Str })
        });

        if (!response.ok) {
          const errMsg = await response.json();
          throw new Error(errMsg.error || 'クレジットカード明細の解析・照合に失敗しました。');
        }

        const data = await response.json();
        if (data.missingTransactions && Array.isArray(data.missingTransactions)) {
          setPdfAnalysisResult(
            data.missingTransactions.map((tx: any, idx: number) => ({
              ...tx,
              tempId: idx,
              selected: true // Selected to import by default
            }))
          );
        } else {
          setPdfAnalysisResult([]);
        }
      } catch (err: any) {
        console.error('Statement PDF processing failure:', err);
        setPdfError(err.message || 'PDFの解析中にネットワークエラーが発生しました。');
      } finally {
        setPdfAnalyzing(false);
      }
    };
    reader.onerror = () => {
      setPdfError('ファイルの読み込みに失敗しました。');
      setPdfAnalyzing(false);
    };
    reader.readAsDataURL(file);
  };

  // Bulk save parsed entries
  const handleBulkInsert = async () => {
    if (!pdfAnalysisResult || pdfAnalysisResult.length === 0) return;
    const itemsToInsert = pdfAnalysisResult.filter(item => item.selected);
    
    if (itemsToInsert.length === 0) {
      alert('追加用に選択された項目がありません。');
      return;
    }

    setBulkSaving(true);
    try {
      const response = await fetch('/api/transactions/bulk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ items: itemsToInsert })
      });

      if (!response.ok) throw new Error('一括保存の実行に失敗しました。');

      const result = await response.json();
      alert(`照合完了：既に登録されている収支を除外した、新しく発見された${result.count}件の取引履歴を追加・更新しました。`);
      setPdfAnalysisResult(null);
      onRefresh();
    } catch (err: any) {
      alert(err.message || '一括保存中にエラーが発生しました。');
    } finally {
      setBulkSaving(false);
    }
  };

  // Modify individual fields in parsed gaps array
  const handleEditParsedItem = (tempId: number, field: string, value: any) => {
    if (!pdfAnalysisResult) return;
    setPdfAnalysisResult(prev =>
      prev ? prev.map(item => (item.tempId === tempId ? { ...item, [field]: value } : item)) : null
    );
  };

  // Classify category using Gemini on Server
  const handleAIClassify = async () => {
    if (!title) {
      alert('自動判定するには、先に店名（Chipotle、Targetなど）を入力してください！');
      return;
    }
    setClassifying(true);
    setAiNotice(null);
    try {
      const response = await fetch('/api/ai/classify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ title, memo, amount }),
      });

      if (!response.ok) throw new Error('AI estimation failed');
      const data = await response.json();

      if (data.category) {
        // Find matched category in seeded categories
        const matched = categories.find(c => c.name.toLowerCase() === data.category.toLowerCase());
        if (matched) {
          setCategoryId(matched.id.toString());
          setAiNotice(`AIが「${matched.name}」と自動推定しました：${data.reason}`);
        } else {
          // Default to other if no matching ID
          const otherCat = categories.find(c => c.name === 'Other');
          if (otherCat) setCategoryId(otherCat.id.toString());
          setAiNotice(`AI 推定（Other）: ${data.reason}`);
        }
      }
    } catch (error) {
      console.error('Classification error:', error);
      setAiNotice('AI連携での判定に失敗しました。カテゴリは手動で選択できます。');
    } finally {
      setClassifying(false);
    }
  };

  // Submit / Add Transaction
  const handleSubmitTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !amount || !categoryId || !date) {
      alert('必須項目をすべて入力してください。');
      return;
    }

    try {
      const url = editingId ? `/api/transactions/${editingId}` : '/api/transactions';
      const method = editingId ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          type,
          amount: parseFloat(amount),
          currency,
          categoryId: parseInt(categoryId),
          title,
          memo,
          date
        }),
      });

      if (!response.ok) throw new Error('Failed to save transaction');

      // Clear form
      setTitle('');
      setAmount('');
      setMemo('');
      setCategoryId('');
      setEditingId(null);
      setAiNotice(null);
      onRefresh();
    } catch (err: any) {
      alert(err.message || '保存に失敗しました。');
    }
  };

  // Delete Transaction
  const handleDeleteTx = async (id: number) => {
    if (!confirm('本当にこの履歴を削除しますか？')) return;
    try {
      const response = await fetch(`/api/transactions/${id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      if (!response.ok) throw new Error('Delete failed');
      onRefresh();
    } catch (err: any) {
      alert(err.message || '削除に失敗しました。');
    }
  };

  // Edit Trigger (Fill Form)
  const handleEditTrigger = (tx: Transaction) => {
    setEditingId(tx.id);
    setTitle(tx.title);
    setAmount(tx.amount.toString());
    setCurrency(tx.currency);
    setCategoryId(tx.categoryId.toString());
    setMemo(tx.memo || '');
    setDate(tx.date);
    setType(tx.type);
    setAiNotice('編集モード：内容を更新して登録ボタンを押してください。');
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setTitle('');
    setAmount('');
    setMemo('');
    setCategoryId('');
    setAiNotice(null);
  };

  // Filter transactions
  const filteredTxs = transactions.filter(tx => {
    const matchesCat = !filterCategory || tx.categoryId.toString() === filterCategory;
    const matchesType = !filterType || tx.type === filterType;
    return matchesCat && matchesType;
  });

  // Unique color mappings for categories
  const getCategoryColor = (name: string) => {
    switch (name) {
      case 'Food': return 'bg-[#fef3c7] text-[#b45309] border-[#fde68a]';
      case 'Grocery': return 'bg-[#dcfce7] text-[#15803d] border-[#bbf7d0]';
      case 'Transportation': return 'bg-[#e0f2fe] text-[#0369a1] border-[#bae6fd]';
      case 'Shopping': return 'bg-[#f3e8ff] text-[#6b21a8] border-[#e9d5ff]';
      case 'Housing': return 'bg-[#ffe4e6] text-[#be123c] border-[#fecdd3]';
      case 'Study': return 'bg-[#ecfccb] text-[#4d7c0f] border-[#d9f99d]';
      case 'Travel': return 'bg-[#ffedd5] text-[#c2410c] border-[#fed7aa]';
      case 'Entertainment': return 'bg-[#fae8ff] text-[#86198f] border-[#f5d0fe]';
      default: return 'bg-[#f1f5f9] text-[#475569] border-[#e2e8f0]';
    }
  };

  return (
    <div className="space-y-8">
      
      {/* PDF Statement Import Section */}
      <div className="bg-white border border-[#eae6db] rounded-2xl p-6 shadow-sm font-sans">
        <div className="flex items-center gap-2 mb-4">
          <div className="p-1.5 bg-[#fef3c7] rounded-lg">
            <Upload className="w-4.5 h-4.5 text-[#d97706]" />
          </div>
          <div>
            <h2 className="font-display font-bold text-lg text-[#1e1e1a]">
              利用明細自動照合・収支つけ足し (PDFインポート)
            </h2>
            <p className="text-xs text-[#78716c] mt-0.5">
              クレジットカードや銀行のPDF明細をドラッグ＆ドロップすると、AIが内容を抽出。すでにデータベースに存在する取引を除外し、欠けている取引のみをリスト化して、一瞬で登録を更新できます。
            </p>
          </div>
        </div>

        {/* Drag & Drop Space */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
            dragOver 
              ? 'border-[#d97706] bg-[#fffbeb]' 
              : 'border-[#eae6db] bg-[#faf9f6]/40 hover:bg-[#faf9f6]'
          }`}
          id="pdf_drop_zone"
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileSelect}
            accept="application/pdf"
            className="hidden"
          />
          <UploadCloud className="w-10 h-10 mx-auto text-[#d97706]/70 mb-2" />
          <p className="text-xs font-bold text-[#2a2a24]">
            ドラッグ＆ドロップ、またはクリックしてPDF明細書を選択してください
          </p>
          <p className="text-[11px] text-[#a8a29e] mt-1">
            対応形式: PDFファイル (Geminiが文字を読み取り、現在の家計簿履歴と自動対比します)
          </p>
        </div>

        {/* Loading of PDF processing */}
        {pdfAnalyzing && (
          <div className="mt-4 p-6 bg-[#fffbeb] border border-[#fde68a] rounded-xl flex flex-col items-center justify-center gap-3 animate-pulse">
            <Loader2 className="w-8 h-8 text-[#d97706] animate-spin" />
            <div className="text-center">
              <p className="text-xs font-bold text-[#b45309]">AIがクレジットカード明細をスキャンして自動照合中...</p>
              <p className="text-[10px] text-[#c2410c] mt-1">
                重複を排除した「欠けているお取引（収支Gaps）」のみを取り出しています。少々お待ちください。
              </p>
            </div>
          </div>
        )}

        {/* Error Notification */}
        {pdfError && (
          <div className="mt-4 p-3 bg-rose-50 border border-rose-100 text-[#ef4444] text-xs rounded-xl flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{pdfError}</span>
          </div>
        )}

        {/* Display identified missing transactions gaps list */}
        {pdfAnalysisResult && (
          <div className="mt-6 border-t border-[#f0ede4] pt-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-[#1c1917] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  照合結果：新しく追加候補の取引 ({pdfAnalysisResult.length}件)
                </h3>
                <p className="text-[11px] text-[#78716c]">
                  すでに家計簿に登録されている収支は完全に除外されました。以下の不足している項目を登録します。項目をクリックして変更可能です。
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPdfAnalysisResult(null)}
                  className="px-3 py-1.5 border border-[#d8d4c7] text-[#57534e] text-xs font-bold rounded-lg hover:bg-[#faf9f6]/80 transition-colors"
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  onClick={handleBulkInsert}
                  disabled={bulkSaving || pdfAnalysisResult.filter(i => i.selected).length === 0}
                  className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors"
                >
                  {bulkSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>追加中..</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>選択した{pdfAnalysisResult.filter(i => i.selected).length}件を一括追加・同期</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {pdfAnalysisResult.length === 0 ? (
              <div className="p-8 bg-[#f6fbf7] text-[#15803d] border border-[#dcfce7] rounded-xl text-center font-sans">
                <CheckCircle2 className="w-10 h-10 mx-auto text-[#15803d] mb-2" />
                <p className="text-xs font-bold">全てのお取引がすでに登録されています！</p>
                <p className="text-[10px] text-stone-500 mt-1 font-sans">重複する明細は見つかりませんでした（同期完璧）。</p>
              </div>
            ) : (
              <div className="overflow-x-auto border border-[#eae6db] rounded-xl font-sans">
                <table className="min-w-full divide-y divide-[#eae6db] text-left">
                  <thead className="bg-[#faf9f6]">
                    <tr className="text-[11px] font-bold text-[#57534e]">
                      <th className="px-4 py-3 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={pdfAnalysisResult.every(i => i.selected)}
                          onChange={(e) => {
                            const val = e.target.checked;
                            setPdfAnalysisResult(prev => prev ? prev.map(i => ({ ...i, selected: val })) : null);
                          }}
                          className="rounded text-[#d97706] focus:ring-[#d97706]"
                        />
                      </th>
                      <th className="px-4 py-3">日付</th>
                      <th className="px-4 py-3">店名・内容</th>
                      <th className="px-4 py-3">金額 & 通貨</th>
                      <th className="px-4 py-3">カテゴリ自動マッピング</th>
                      <th className="px-4 py-3">タイプ</th>
                      <th className="px-4 py-3">メモ (詳細)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eae6db] bg-white text-xs">
                    {pdfAnalysisResult.map((item) => (
                      <tr 
                        key={item.tempId} 
                        className={`hover:bg-[#faf9f6]/30 transition-colors ${!item.selected ? 'opacity-55' : ''}`}
                      >
                        <td className="px-4 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={item.selected}
                            onChange={(e) => handleEditParsedItem(item.tempId, 'selected', e.target.checked)}
                            className="rounded text-[#d97706] focus:ring-[#d97706]"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="date"
                            value={item.date}
                            onChange={(e) => handleEditParsedItem(item.tempId, 'date', e.target.value)}
                            className="w-28 bg-transparent border border-transparent hover:border-[#eae6db] focus:border-[#d97706] focus:bg-white rounded px-1.5 py-0.5 text-stone-800"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) => handleEditParsedItem(item.tempId, 'title', e.target.value)}
                            className="w-full bg-transparent border border-transparent hover:border-[#eae6db] focus:border-[#d97706] focus:bg-white rounded px-1.5 py-0.5 font-semibold text-stone-800"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              step="any"
                              value={item.amount}
                              onChange={(e) => handleEditParsedItem(item.tempId, 'amount', parseFloat(e.target.value))}
                              className="w-16 bg-transparent border border-transparent hover:border-[#eae6db] focus:border-[#d97706] focus:bg-white rounded px-1.5 py-0.5 font-mono text-stone-800"
                            />
                            <select
                              value={item.currency}
                              onChange={(e) => handleEditParsedItem(item.tempId, 'currency', e.target.value)}
                              className="bg-transparent border border-transparent hover:border-[#eae6db] rounded px-1 py-0.5 font-mono text-stone-600 focus:outline-none"
                            >
                              <option value="USD">USD ($)</option>
                              <option value="JPY">JPY (¥)</option>
                            </select>
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <select
                            value={item.categoryId || ''}
                            onChange={(e) => {
                              const cid = parseInt(e.target.value);
                              const found = categories.find(c => c.id === cid);
                              handleEditParsedItem(item.tempId, 'categoryId', cid);
                              if (found) handleEditParsedItem(item.tempId, 'categoryName', found.name);
                            }}
                            className="bg-transparent border border-transparent hover:border-[#eae6db] focus:border-[#d97706] focus:bg-white rounded px-2 py-1 focus:outline-none text-stone-800"
                          >
                            <option value="">-- 未選択 --</option>
                            {categories.map(c => (
                              <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-2.5">
                          <select
                            value={item.type}
                            onChange={(e) => handleEditParsedItem(item.tempId, 'type', e.target.value)}
                            className="bg-transparent border border-transparent hover:border-[#eae6db] rounded px-1.5 py-1 text-[11px] focus:outline-none text-stone-800"
                          >
                            <option value="expense">支出 (Exp.)</option>
                            <option value="income">収入 (Inc.)</option>
                          </select>
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            value={item.memo || ''}
                            placeholder="カード末尾など"
                            onChange={(e) => handleEditParsedItem(item.tempId, 'memo', e.target.value)}
                            className="w-full bg-transparent border border-transparent hover:border-[#eae6db] focus:border-[#d97706] focus:bg-white rounded px-1.5 py-0.5 text-stone-700"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      
      {/* 1. Transaction Registrar Form (Left Column) */}
      <div className="lg:col-span-5 bg-white border border-[#eae6db] rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-4 border-b border-[#faf8f4] pb-3">
          <div className="p-1.5 bg-[#fef3c7] rounded-lg">
            <Sparkles className="w-4 h-4 text-[#d97706]" />
          </div>
          <h2 className="font-display font-bold text-lg text-[#1e1e1a]">
            {editingId ? '家計簿履歴の編集' : '家計簿データの記録'}
          </h2>
        </div>

        <form onSubmit={handleSubmitTx} className="space-y-4 font-sans">
          
          {/* Income vs Expense Selection Toggle */}
          <div className="flex bg-[#faf8f4] rounded-lg p-1 border border-[#eae6db]">
            <button
              type="button"
              onClick={() => setType('expense')}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                type === 'expense' ? 'bg-[#d97706] text-white' : 'text-[#78716c] hover:text-[#57534e]'
              }`}
            >
              支出 (Expense)
            </button>
            <button
              type="button"
              onClick={() => setType('income')}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                type === 'income' ? 'bg-[#15803d] text-white' : 'text-[#78716c] hover:text-[#57534e]'
              }`}
            >
              収入 (Income)
            </button>
          </div>

          {/* Title & AI classify trigger */}
          <div>
            <label className="block text-xs font-semibold text-[#57534e] mb-1">店名・内容 *</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Chipotle, Target, CVS, Uber etc."
                className="flex-1 bg-[#fafaf9] border border-[#d8d4c7] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[#d97706]"
                required
              />
              <button
                type="button"
                onClick={handleAIClassify}
                disabled={classifying}
                className="px-3 bg-[#fdf2e9] hover:bg-[#fed7aa] text-[#c2410c] border border-[#fbd38d] text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors disabled:opacity-50"
                title="Gemini AIが自動的にカテゴリを判定します"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {classifying ? '分類中..' : 'AI分類'}
              </button>
            </div>
          </div>

          {/* Amount and Currency */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#57534e] mb-1">金額 *</label>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="18.5"
                  className="w-full bg-[#fafaf9] border border-[#d8d4c7] rounded-lg pl-7 pr-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-[#d97706]"
                  required
                />
                <div className="absolute left-2.5 top-2.5 text-[#a8a29e] font-mono text-xs font-semibold">
                  {currency === 'USD' ? '$' : '¥'}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#57534e] mb-1">通貨</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full bg-[#fafaf9] border border-[#d8d4c7] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[#d97706]"
              >
                <option value="USD">USD ($ - ドル)</option>
                <option value="JPY">JPY (¥ - 円)</option>
              </select>
            </div>
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-semibold text-[#57534e] mb-1">カテゴリ *</label>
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

          {/* Date & Memo */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#57534e] mb-1">日付 *</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-[#fafaf9] border border-[#d8d4c7] rounded-lg px-3 py-2 text-sm font-mono focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#57534e] mb-1">メモ (オプション)</label>
              <input
                type="text"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="burrito, Uber split"
                className="w-full bg-[#fafaf9] border border-[#d8d4c7] rounded-lg px-3 py-2 text-sm focus:outline-none"
              />
            </div>
          </div>

          {/* AI Banner */}
          {aiNotice && (
            <div className="p-3 bg-[#fffbeb] border border-[#fde68a] text-[#b45309] text-xs rounded-xl flex gap-2 items-start">
              <CheckCircle2 className="w-4 h-4 mt-0.5 text-[#d97706] shrink-0" />
              <span>{aiNotice}</span>
            </div>
          )}

          {/* Buttons */}
          <div className="flex gap-2 pt-2">
            {editingId && (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="flex-1 py-2.5 px-4 border border-[#d8d4c7] text-[#57534e] hover:bg-[#faf9f6] rounded-xl text-xs font-bold font-sans transition-colors"
              >
                キャンセル
              </button>
            )}
            <button
              type="submit"
              className="flex-3 py-2.5 px-4 bg-[#d97706] hover:bg-[#b45309] text-white font-bold rounded-xl text-xs tracking-wide transition-colors"
            >
              {editingId ? '家計簿を更新する' : '家計簿を記録する'}
            </button>
          </div>

        </form>
      </div>

      {/* 2. Transactions Listing & Filters (Right Column) */}
      <div className="lg:col-span-7 bg-white border border-[#eae6db] rounded-2xl p-6 shadow-sm">
        
        {/* Header and Filter triggers */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#faf8f4] pb-4 mb-4">
          <h2 className="font-display font-bold text-lg text-[#1e1e1a]">
            記録一覧 ({filteredTxs.length}件)
          </h2>
          
          <div className="flex flex-wrap items-center gap-2">
            {/* Filter by Type */}
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="bg-[#faf9f6] border border-[#d8d4c7] text-xs font-semibold px-2 py-1.5 rounded-lg focus:outline-none"
            >
              <option value="">全ての取引</option>
              <option value="expense">支出のみ</option>
              <option value="income">収入のみ</option>
            </select>

            {/* Filter by Category */}
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="bg-[#faf9f6] border border-[#d8d4c7] text-xs font-semibold px-2 py-1.5 rounded-lg focus:outline-none"
            >
              <option value="">全てのカテゴリ</option>
              {categories.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>

            {(filterCategory || filterType) && (
              <button
                onClick={() => { setFilterCategory(''); setFilterType(''); }}
                className="p-1.5 hover:bg-[#faf8f4] text-[#78716c] hover:text-[#2a2a24] rounded-lg"
                title="フィルターをクリア"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* List of items */}
        {filteredTxs.length === 0 ? (
          <div className="py-12 text-center text-[#a8a29e] font-sans">
            <FileText className="w-10 h-10 mx-auto text-[#e3dac9] mb-3" />
            <p className="text-sm font-medium">条件に一致するお取引が見つかりません。</p>
            <p className="text-xs mt-1">支出や収入を追加してみてください。</p>
          </div>
        ) : (
          <div className="space-y-3.5 max-h-[500px] overflow-y-auto pr-1">
            {filteredTxs.map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between p-3.5 bg-[#faf9f6]/60 hover:bg-[#faf9f6] border border-[#f0ede4] rounded-xl transition-colors font-sans"
              >
                <div className="flex items-start gap-3">
                  {/* Category tag */}
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 mt-0.5 ${getCategoryColor(tx.categoryName || '')}`}>
                    {tx.categoryName}
                  </span>

                  <div>
                    {/* Title */}
                    <div className="text-sm font-semibold text-[#1c1917] flex items-center gap-1.5">
                      {tx.title}
                      {tx.memo && (
                        <span className="text-[11px] text-[#78716c] font-normal font-mono bg-[#f5f2eb] px-1.5 py-0.2 rounded">
                          {tx.memo}
                        </span>
                      )}
                    </div>
                    {/* Date */}
                    <div className="text-xs text-[#a8a29e] flex items-center gap-1 mt-0.5 font-mono">
                      <Calendar className="w-3 h-3" />
                      {tx.date}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  {/* Amount with colored prefix */}
                  <div className={`text-sm font-mono font-bold ${tx.type === 'expense' ? 'text-[#b45309]' : 'text-[#15803d]'}`}>
                    {tx.type === 'expense' ? '-' : '+'}
                    {tx.currency === 'USD' ? '$' : '¥'}
                    {tx.amount.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                  </div>

                  {/* Actions (Edit / Delete) */}
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleEditTrigger(tx)}
                      className="p-1.5 hover:bg-[#faf2e9] text-[#78716c] hover:text-[#d97706] rounded-lg transition-colors"
                      title="履歴を編集"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteTx(tx.id)}
                      className="p-1.5 hover:bg-red-50 text-[#78716c] hover:text-red-600 rounded-lg transition-colors"
                      title="履歴を削除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

              </div>
            ))}
          </div>
        )}

      </div>

    </div>
  </div>
  );
}

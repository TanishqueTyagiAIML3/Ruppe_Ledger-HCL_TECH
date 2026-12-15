import React, { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  ExpenseCategory,
  categoriseDescription,
} from '../utils/expensePipeline';
import { validateExpenseInput } from '../utils/analytics';

interface AddExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (entry: {
    txDate: string;
    description: string;
    category: ExpenseCategory;
    amount: number;
    isRefund: boolean;
  }) => Promise<void>;
}

export function AddExpenseModal({ isOpen, onClose, onSave }: AddExpenseModalProps) {
  const [txDate, setTxDate] = useState('2026-06-28');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Food & Cafes');
  const [amount, setAmount] = useState('');
  const [entryType, setEntryType] = useState<'expense' | 'refund'>('expense');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [categorising, setCategorising] = useState(false);
  const [catHint, setCatHint] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSmartCategorise = async () => {
    const trimmed = description.trim();
    if (trimmed.length < 2) {
      setFieldErrors((prev) => ({
        ...prev,
        description: 'Enter a merchant description before auto-categorising.',
      }));
      return;
    }
    setCategorising(true);
    setCatHint(null);
    try {
      const res = await fetch('/api/ai/categorise', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: trimmed }),
      });
      if (res.ok) {
        const data = await res.json();
        setCategory(data.category);
        setCatHint(`Gemini Flash-Lite: ${data.rationale}`);
      } else {
        const ruleCat = categoriseDescription(trimmed);
        setCategory(ruleCat);
        setCatHint(`Keyword rule match assigned ${ruleCat}.`);
      }
    } catch {
      const ruleCat = categoriseDescription(trimmed);
      setCategory(ruleCat);
      setCatHint(`Keyword rule match assigned ${ruleCat}.`);
    } finally {
      setCategorising(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const validation = validateExpenseInput({
      txDate,
      description,
      category,
      amount,
      isRefund: entryType === 'refund',
    });

    if (!validation.valid || !validation.parsed) {
      setFieldErrors(validation.errors as Record<string, string>);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      await onSave(validation.parsed);
      setDescription('');
      setAmount('');
      setEntryType('expense');
      setCatHint(null);
      onClose();
    } catch (err: any) {
      setSubmitError(err?.message || 'Unable to save expense entry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-expense-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-[#111827] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 id="add-expense-title" className="text-base font-semibold text-slate-100">
              Add New Expense
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Log a debit transaction or credit refund in INR (₹)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add expense dialog"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          {/* Segmented Entry Type Control */}
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0B1120] p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => setEntryType('expense')}
              className={`rounded-md py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                entryType === 'expense'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Expense Outflow
            </button>
            <button
              type="button"
              onClick={() => setEntryType('refund')}
              className={`rounded-md py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                entryType === 'refund'
                  ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-800/60'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Refund Credit (-)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="expense-date"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Transaction Date
              </label>
              <input
                id="expense-date"
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
              {fieldErrors.txDate && (
                <p className="mt-1 text-xs text-red-400" role="alert">
                  {fieldErrors.txDate}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="expense-amount"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Amount (INR ₹)
              </label>
              <input
                id="expense-amount"
                type="number"
                step="0.01"
                placeholder="1850"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              {fieldErrors.amount && (
                <p className="mt-1 text-xs text-red-400" role="alert">
                  {fieldErrors.amount}
                </p>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="expense-description"
                className="text-xs font-medium text-slate-300"
              >
                Merchant / Description
              </label>
              <button
                type="button"
                onClick={handleSmartCategorise}
                disabled={categorising}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300 disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {categorising ? 'Classifying...' : 'Auto-Categorise'}
              </button>
            </div>
            <input
              id="expense-description"
              type="text"
              placeholder="e.g., Chai Point Espresso or Tata Cliq Partial Refund"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
            {fieldErrors.description && (
              <p className="mt-1 text-xs text-red-400" role="alert">
                {fieldErrors.description}
              </p>
            )}
            {catHint && <p className="mt-1 text-xs text-sky-400">{catHint}</p>}
          </div>

          <div>
            <label
              htmlFor="expense-category"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Category
            </label>
            <select
              id="expense-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            {fieldErrors.category && (
              <p className="mt-1 text-xs text-red-400" role="alert">
                {fieldErrors.category}
              </p>
            )}
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-red-900/80 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-300"
            >
              {submitError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-slate-100 transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {saving ? 'Saving...' : 'Save Transaction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { GlassCard } from '../components/ui/GlassCard';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { apiRequest } from '../lib/api';
import type { Notice, NoticeAnalysis } from '../types';

const CATEGORIES = ['All', 'Academic', 'Exam', 'Event', 'Placement', 'General'] as const;

interface NoticesPageProps {
  onRefreshDashboard: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function NoticesPage({ onRefreshDashboard, onNotify }: NoticesPageProps) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [category, setCategory] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // AI Notice Summarizer
  const [pasteText, setPasteText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<NoticeAnalysis | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Notice CRUD modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Notice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Notice | null>(null);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [noticeCategory, setNoticeCategory] = useState<Notice['category']>('Academic');
  const [isImportant, setIsImportant] = useState(false);

  const loadNotices = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (category !== 'All') params.set('category', category);
      if (search.trim()) params.set('q', search.trim());
      const data = await apiRequest<{ notices: Notice[] }>(`/notices?${params.toString()}`);
      setNotices(data.notices);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [category, search, onNotify]);

  useEffect(() => {
    loadNotices();
  }, [loadNotices]);

  const handleAnalyzeText = async (textToAnalyze: string, noticeId?: number) => {
    if (!textToAnalyze.trim()) return;
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const data = await apiRequest<{ analysis: NoticeAnalysis }>('/notices/analyze', {
        method: 'POST',
        body: JSON.stringify({ text: textToAnalyze, noticeId }),
      });
      setAnalysisResult(data.analysis);
      setPasteText(textToAnalyze);
      if (noticeId) await loadNotices();
      onNotify('success', 'Notice analyzed from source text.');
    } catch (err) {
      const msg = (err as Error).message;
      setAnalysisError(msg);
      onNotify('error', msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAddActionableTask = async (task: {
    title: string;
    due_date: string | null;
    priority: 'low' | 'medium' | 'high';
  }) => {
    try {
      const fallbackDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
      await apiRequest('/assignments', {
        method: 'POST',
        body: JSON.stringify({
          title: task.title,
          subject: 'Campus Notice Action',
          due_date: task.due_date || fallbackDate,
          priority: task.priority,
          description: 'Extracted via Campus Notice Intelligence.',
        }),
      });
      await onRefreshDashboard();
      onNotify('success', `Added "${task.title}" to Assignments!`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setContent('');
    setNoticeCategory('Academic');
    setIsImportant(false);
    setModalOpen(true);
  };

  const openEdit = (n: Notice) => {
    setEditing(n);
    setTitle(n.title);
    setContent(n.content);
    setNoticeCategory(n.category);
    setIsImportant(n.is_important);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = { title, content, category: noticeCategory, is_important: isImportant };
      if (editing) {
        await apiRequest(`/notices/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Notice updated.');
      } else {
        await apiRequest('/notices', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Notice posted.');
      }
      setModalOpen(false);
      await loadNotices();
      await onRefreshDashboard();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const toggleRead = async (id: number) => {
    try {
      await apiRequest(`/notices/${id}/read`, { method: 'PATCH' });
      await loadNotices();
      await onRefreshDashboard();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/notices/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadNotices();
      await onRefreshDashboard();
      onNotify('success', 'Notice deleted.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const filteredNotices = notices.filter((n) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Campus Notice Intelligence</h2>
          <p className="text-xs text-slate-400">
            Manage campus circulars and extract deadlines, instructions, and tasks strictly from notice text.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2.5 text-xs font-semibold text-white shadow-glow"
        >
          <Plus className="h-4 w-4" />
          Add Notice
        </button>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left: Notice Board */}
        <div className="space-y-4 xl:col-span-7">
          <GlassCard padding="p-3.5" className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter notices by category">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  aria-pressed={category === c}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    category === c
                      ? 'border border-violet-500/40 bg-violet-600/25 text-white'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-52">
              <label htmlFor="notices-search" className="sr-only">
                Search campus notices
              </label>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              />
              <input
                id="notices-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notices..."
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-400 focus:border-violet-500 focus:outline-none"
              />
            </div>
          </GlassCard>

          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="glass-surface h-32 animate-pulse rounded-2xl" />
              ))}
            </div>
          ) : filteredNotices.length === 0 ? (
            <GlassCard className="py-12 text-center text-xs text-slate-400">
              No notices found for this filter.
            </GlassCard>
          ) : (
            <div className="space-y-3">
              {filteredNotices.map((n) => (
                <GlassCard key={n.id} hover>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={n.is_important ? 'amber' : 'cyan'}>{n.category}</Badge>
                      {n.is_important && (
                        <Badge variant="rose">
                          <Star className="h-3 w-3" /> Important
                        </Badge>
                      )}
                      {!n.is_read && <Badge variant="purple">Unread</Badge>}
                      <span className="font-mono text-[11px] text-slate-500">{n.posted_date}</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAnalyzeText(`${n.title}\n\n${n.content}`, n.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-violet-500/35 bg-violet-500/15 px-2.5 py-1 text-[11px] font-semibold text-violet-200 hover:bg-violet-500/25"
                      >
                        <Sparkles className="h-3 w-3" />
                        Analyze
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleRead(n.id)}
                        aria-label={n.is_read ? `Mark "${n.title}" unread` : `Mark "${n.title}" read`}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10"
                        title={n.is_read ? 'Mark unread' : 'Mark read'}
                      >
                        {n.is_read ? (
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(n)}
                        aria-label={`Edit notice "${n.title}"`}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(n)}
                        aria-label={`Delete notice "${n.title}"`}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <h3 className="mt-2.5 font-display text-sm font-bold text-white">{n.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{n.content}</p>
                </GlassCard>
              ))}
            </div>
          )}
        </div>

        {/* Right: AI Notice Summarizer */}
        <div className="xl:col-span-5">
          <GlassCard className="sticky top-24 space-y-4 border-violet-500/30">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Sparkles className="h-4 w-4 text-cyan-400" />
              AI Notice Summarizer & Action Extractor
            </div>
            <p className="text-xs text-slate-400">
              Paste any circular or click &quot;Analyze&quot; on a notice. Facts and deadlines are extracted strictly from the text without inventing details.
            </p>

            <textarea
              rows={5}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Paste raw campus notice text here..."
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs leading-relaxed text-white placeholder-slate-500 focus:border-violet-500 focus:outline-none"
            />

            <button
              type="button"
              disabled={!pasteText.trim() || analyzing}
              onClick={() => handleAnalyzeText(pasteText)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 py-2.5 text-xs font-semibold text-white shadow-glow disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {analyzing ? 'Extracting Facts...' : 'Summarize & Extract Tasks'}
            </button>

            {analysisError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-100">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{analysisError}</span>
              </div>
            )}

            {analysisResult && (
              <div className="space-y-3 rounded-2xl border border-white/10 bg-black/30 p-4 text-xs">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
                    Summary
                  </div>
                  <p className="mt-1 leading-relaxed text-slate-200">{analysisResult.summary}</p>
                </div>

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                    Extracted Deadlines
                  </div>
                  <ul className="mt-1 space-y-1 text-slate-300">
                    {analysisResult.deadlines.map((d, i) => (
                      <li key={i}>• {d}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-400">
                    Important Instructions
                  </div>
                  <ul className="mt-1 space-y-1 text-slate-300">
                    {analysisResult.important_instructions.map((inst, i) => (
                      <li key={i}>• {inst}</li>
                    ))}
                  </ul>
                </div>

                {analysisResult.actionable_tasks.length > 0 && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                      Actionable Tasks
                    </div>
                    <div className="space-y-2">
                      {analysisResult.actionable_tasks.map((task, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-2.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-white">{task.title}</p>
                            <p className="text-[10px] text-slate-400">
                              Due: {task.due_date || 'Not specified in notice'} • Priority: {task.priority}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAddActionableTask(task)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-600/40"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Add Task
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {analysisResult.grounded_note && (
                  <p className="border-t border-white/10 pt-2 text-[10px] italic text-slate-500">
                    {analysisResult.grounded_note}
                  </p>
                )}
              </div>
            )}
          </GlassCard>
        </div>
      </div>

      {/* Add / Edit Notice Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Campus Notice' : 'Post Campus Notice'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-slate-300">Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Category</label>
              <select
                value={noticeCategory}
                onChange={(e) => setNoticeCategory(e.target.value as Notice['category'])}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white"
              >
                {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <label className="mt-5 flex items-center gap-2 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={isImportant}
                onChange={(e) => setIsImportant(e.target.checked)}
                className="rounded border-white/20 accent-violet-500"
              />
              Mark as Important Notice
            </label>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Content</label>
            <textarea
              rows={4}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2 text-xs font-semibold text-white"
            >
              {editing ? 'Save Notice' : 'Post Notice'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Notice"
        description={
          deleteTarget ? `Delete notice "${deleteTarget.title}" permanently?` : ''
        }
      />
    </div>
  );
}

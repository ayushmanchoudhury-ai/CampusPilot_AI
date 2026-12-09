import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, Edit3, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { GlassCard } from '../components/ui/GlassCard';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { apiRequest } from '../lib/api';
import type { StudyPlan } from '../types';

interface StudyPlannerPageProps {
  onRefreshDashboard: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function StudyPlannerPage({ onRefreshDashboard, onNotify }: StudyPlannerPageProps) {
  const [plans, setPlans] = useState<StudyPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  // Generator inputs
  const [title, setTitle] = useState('');
  const [focusSubject, setFocusSubject] = useState('Mathematics');
  const [subjectsInput, setSubjectsInput] = useState(
    'Mathematics, Data Structures, Operating Systems, Computer Networks'
  );
  const [dailyHours, setDailyHours] = useState(3.5);
  const [examDate, setExamDate] = useState('');
  const [focusPriority, setFocusPriority] = useState<'low' | 'medium' | 'high'>('high');

  // Edit plan modal
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editHours, setEditHours] = useState(3);

  // Add custom session modal
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [sDay, setSDay] = useState('Monday');
  const [sDate, setSDate] = useState(new Date().toISOString().slice(0, 10));
  const [sSubject, setSSubject] = useState('');
  const [sTopic, setSTopic] = useState('');
  const [sStart, setSStart] = useState('18:00');
  const [sDuration, setSDuration] = useState(60);
  const [sType, setSType] = useState<'study' | 'revision' | 'break'>('study');
  const [sPriority, setSPriority] = useState<'low' | 'medium' | 'high'>('medium');

  const [deletePlanTarget, setDeletePlanTarget] = useState<StudyPlan | null>(null);

  const loadPlans = useCallback(
    async (preferId?: number) => {
      try {
        setLoading(true);
        const data = await apiRequest<{ plans: StudyPlan[] }>('/study-plans');
        setPlans(data.plans);
        if (preferId && data.plans.some((p) => p.id === preferId)) {
          setSelectedPlanId(preferId);
        } else if (data.plans.length > 0) {
          setSelectedPlanId((current) =>
            data.plans.some((p) => p.id === current) ? current : data.plans[0].id
          );
        }
      } catch (err) {
        onNotify('error', (err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  const activePlan = plans.find((p) => p.id === selectedPlanId) || plans[0] || null;

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setGenerateError(null);
    try {
      const subjects = subjectsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const priorities: Record<string, 'low' | 'medium' | 'high'> = {};
      if (focusSubject.trim()) {
        priorities[focusSubject.trim()] = focusPriority;
      }

      const data = await apiRequest<{ plan: StudyPlan }>('/study-plans/generate', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim() || undefined,
          focusSubject: focusSubject.trim(),
          subjects,
          dailyHours: Number(dailyHours),
          examDate,
          priorities,
        }),
      });
      setTitle('');
      await loadPlans(data.plan.id);
      await onRefreshDashboard();
      onNotify('success', `Study plan "${data.plan.title}" generated and saved.`);
    } catch (err) {
      const msg = (err as Error).message;
      setGenerateError(msg);
      onNotify('error', msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleSession = async (sessionId: number) => {
    try {
      await apiRequest(`/study-plans/sessions/${sessionId}/toggle`, { method: 'PATCH' });
      await loadPlans(activePlan?.id);
      await onRefreshDashboard();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleDeleteSession = async (sessionId: number) => {
    try {
      await apiRequest(`/study-plans/sessions/${sessionId}`, { method: 'DELETE' });
      await loadPlans(activePlan?.id);
      await onRefreshDashboard();
      onNotify('success', 'Study session removed.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleAddSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlan) return;
    try {
      await apiRequest(`/study-plans/${activePlan.id}/sessions`, {
        method: 'POST',
        body: JSON.stringify({
          day_label: sDay,
          session_date: sDate,
          subject: sSubject,
          topic: sTopic,
          start_time: sStart,
          duration_minutes: Number(sDuration),
          session_type: sType,
          priority: sPriority,
        }),
      });
      setSessionModalOpen(false);
      await loadPlans(activePlan.id);
      await onRefreshDashboard();
      onNotify('success', 'Study session added.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleUpdatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlan) return;
    try {
      await apiRequest(`/study-plans/${activePlan.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: editTitle,
          summary: editSummary,
          daily_hours: Number(editHours),
        }),
      });
      setEditOpen(false);
      await loadPlans(activePlan.id);
      onNotify('success', 'Study plan updated.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleDeletePlan = async () => {
    if (!deletePlanTarget) return;
    try {
      await apiRequest(`/study-plans/${deletePlanTarget.id}`, { method: 'DELETE' });
      setDeletePlanTarget(null);
      await loadPlans();
      await onRefreshDashboard();
      onNotify('success', 'Study plan deleted.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  // Subject-wise time allocation summary for active plan
  const allocationMap = new Map<string, number>();
  if (activePlan) {
    for (const s of activePlan.sessions) {
      if (s.session_type === 'break') continue;
      allocationMap.set(s.subject, (allocationMap.get(s.subject) || 0) + s.duration_minutes);
    }
  }
  const allocations = Array.from(allocationMap.entries());

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-white">AI Study Planner</h2>
        <p className="text-xs text-slate-400">
          Generate weekly study & revision schedules calibrated to your exam dates, assignments, and daily hours.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left: Generator Form + Saved Plans */}
        <div className="space-y-5 xl:col-span-4">
          <GlassCard>
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">
              <Sparkles className="h-4 w-4 text-violet-400" />
              Generate Smart Study Plan
            </div>
            <form onSubmit={handleGenerate} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Plan Title (optional)</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Finals Sprint Schedule"
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Subjects (comma-separated)</label>
                <input
                  type="text"
                  required
                  value={subjectsInput}
                  onChange={(e) => setSubjectsInput(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Primary Focus</label>
                  <input
                    type="text"
                    value={focusSubject}
                    onChange={(e) => setFocusSubject(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Focus Priority</label>
                  <select
                    value={focusPriority}
                    onChange={(e) => setFocusPriority(e.target.value as 'low' | 'medium' | 'high')}
                    className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Daily Hours</label>
                  <input
                    type="number"
                    min={0.5}
                    max={14}
                    step={0.5}
                    value={dailyHours}
                    onChange={(e) => setDailyHours(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Target Exam Date</label>
                  <input
                    type="date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={generating}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 py-2.5 text-xs font-semibold text-white shadow-glow transition hover:brightness-110 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {generating ? 'Generating Plan...' : 'Generate & Save Plan'}
              </button>
              {generateError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-2.5 text-[11px] text-rose-100">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                  <span>{generateError}</span>
                </div>
              )}
            </form>
          </GlassCard>

          <GlassCard>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Saved Plans ({plans.length})
            </h3>
            {loading ? (
              <p className="text-xs text-slate-400">Loading plans...</p>
            ) : plans.length === 0 ? (
              <p className="text-xs text-slate-500">No saved plans yet.</p>
            ) : (
              <div className="space-y-2">
                {plans.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPlanId(p.id)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      activePlan?.id === p.id
                        ? 'border-violet-500/50 bg-violet-500/15'
                        : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-white">{p.title}</span>
                      <Badge variant="cyan">{p.daily_hours}h/d</Badge>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      {p.sessions.filter((s) => s.completed === 1).length}/{p.sessions.length} sessions completed
                    </div>
                  </button>
                ))}
              </div>
            )}
          </GlassCard>
        </div>

        {/* Right: Active Plan Schedule */}
        <div className="xl:col-span-8">
          {!activePlan ? (
            <GlassCard className="py-16 text-center">
              <p className="text-sm text-slate-300">Select or generate a study plan to view sessions.</p>
            </GlassCard>
          ) : (
            <GlassCard className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-lg font-bold text-white">{activePlan.title}</h3>
                    <Badge variant="purple">{activePlan.daily_hours}h / day</Badge>
                    {activePlan.exam_date && <Badge variant="amber">Exam: {activePlan.exam_date}</Badge>}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{activePlan.summary}</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSSubject(activePlan.focus_subject || 'Study');
                      setSessionModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Session
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditTitle(activePlan.title);
                      setEditSummary(activePlan.summary);
                      setEditHours(activePlan.daily_hours);
                      setEditOpen(true);
                    }}
                    className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10"
                    aria-label="Edit plan"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletePlanTarget(activePlan)}
                    className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300"
                    aria-label="Delete plan"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Subject-wise time allocation */}
              {allocations.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {allocations.map(([subj, mins]) => (
                    <div
                      key={subj}
                      className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs"
                    >
                      <span className="font-medium text-white">{subj}:</span>{' '}
                      <span className="text-cyan-300">{(mins / 60).toFixed(1)}h</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Sessions list */}
              <div className="space-y-2.5">
                {activePlan.sessions.map((s) => (
                  <div
                    key={s.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                      s.completed === 1
                        ? 'border-emerald-500/25 bg-emerald-500/[0.05]'
                        : 'border-white/10 bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => handleToggleSession(s.id)}
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                          s.completed === 1
                            ? 'border-emerald-500 bg-emerald-500 text-white'
                            : 'border-slate-500 hover:border-violet-400'
                        }`}
                      >
                        {s.completed === 1 && <Check className="h-3.5 w-3.5" />}
                      </button>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-cyan-300">
                            {s.day_label} • {s.session_date} • {s.start_time}
                          </span>
                          <Badge
                            variant={
                              s.session_type === 'revision'
                                ? 'purple'
                                : s.session_type === 'break'
                                  ? 'emerald'
                                  : 'cyan'
                            }
                          >
                            {s.session_type}
                          </Badge>
                          <Badge variant="slate">{s.duration_minutes}m</Badge>
                        </div>
                        <p
                          className={`mt-1 text-xs font-semibold ${
                            s.completed === 1 ? 'text-slate-400 line-through' : 'text-white'
                          }`}
                        >
                          {s.subject} — {s.topic}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteSession(s.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                      aria-label="Remove session"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </GlassCard>
          )}
        </div>
      </div>

      {/* Edit Plan Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Study Plan">
        <form onSubmit={handleUpdatePlan} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Title</label>
            <input
              type="text"
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Daily Hours</label>
            <input
              type="number"
              step={0.5}
              min={0.5}
              max={14}
              value={editHours}
              onChange={(e) => setEditHours(Number(e.target.value))}
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Summary</label>
            <textarea
              rows={3}
              value={editSummary}
              onChange={(e) => setEditSummary(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2 text-xs font-semibold text-white"
            >
              Save Plan
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Session Modal */}
      <Modal open={sessionModalOpen} onClose={() => setSessionModalOpen(false)} title="Add Study Session">
        <form onSubmit={handleAddSession} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Day</label>
              <select
                value={sDay}
                onChange={(e) => setSDay(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white"
              >
                {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Date</label>
              <input
                type="date"
                required
                value={sDate}
                onChange={(e) => setSDate(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Subject</label>
              <input
                type="text"
                required
                value={sSubject}
                onChange={(e) => setSSubject(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Type</label>
              <select
                value={sType}
                onChange={(e) => setSType(e.target.value as 'study' | 'revision' | 'break')}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white"
              >
                <option value="study">Study</option>
                <option value="revision">Revision</option>
                <option value="break">Break</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Topic</label>
            <input
              type="text"
              required
              value={sTopic}
              onChange={(e) => setSTopic(e.target.value)}
              placeholder="e.g., Practice Eigenvalue Problems"
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Start Time</label>
              <input
                type="time"
                required
                value={sStart}
                onChange={(e) => setSStart(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Minutes</label>
              <input
                type="number"
                min={10}
                max={240}
                value={sDuration}
                onChange={(e) => setSDuration(Number(e.target.value))}
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Priority</label>
              <select
                value={sPriority}
                onChange={(e) => setSPriority(e.target.value as 'low' | 'medium' | 'high')}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSessionModalOpen(false)}
              className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2 text-xs font-semibold text-white"
            >
              Add Session
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deletePlanTarget)}
        onClose={() => setDeletePlanTarget(null)}
        onConfirm={handleDeletePlan}
        title="Delete Study Plan"
        description={
          deletePlanTarget
            ? `Are you sure you want to delete "${deletePlanTarget.title}" and all its scheduled sessions?`
            : ''
        }
      />
    </div>
  );
}

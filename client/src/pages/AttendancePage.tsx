import React, { useCallback, useEffect, useState } from 'react';
import { Calculator, Edit3, Info, Minus, Plus, Trash2 } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { GlassCard } from '../components/ui/GlassCard';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { apiRequest } from '../lib/api';
import type { AttendanceRecord } from '../types';

interface AttendancePageProps {
  onRefreshDashboard: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function AttendancePage({ onRefreshDashboard, onNotify }: AttendancePageProps) {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [overall, setOverall] = useState<AttendanceRecord | null>(null);
  const [targetInput, setTargetInput] = useState(75);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRecord | null>(null);

  const [subject, setSubject] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [totalClasses, setTotalClasses] = useState(20);
  const [presentClasses, setPresentClasses] = useState(16);
  const [subjectTarget, setSubjectTarget] = useState(75);

  const loadAttendance = useCallback(
    async (customTarget: number) => {
      try {
        setLoading(true);
        const data = await apiRequest<{ records: AttendanceRecord[]; overall: AttendanceRecord }>(
          `/attendance?target=${customTarget}`
        );
        setRecords(data.records);
        setOverall(data.overall);
      } catch (err) {
        onNotify('error', (err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    loadAttendance(targetInput);
  }, [loadAttendance, targetInput]);

  const handleQuickMark = async (id: number, status: 'present' | 'absent') => {
    try {
      await apiRequest(`/attendance/${id}/mark`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      await loadAttendance(targetInput);
      await onRefreshDashboard();
      onNotify('success', `Marked 1 class as ${status}.`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setSubject('');
    setSubjectCode('');
    setTotalClasses(20);
    setPresentClasses(16);
    setSubjectTarget(targetInput);
    setModalOpen(true);
  };

  const openEdit = (rec: AttendanceRecord) => {
    setEditing(rec);
    setSubject(rec.subject);
    setSubjectCode(rec.subject_code || '');
    setTotalClasses(rec.total_classes);
    setPresentClasses(rec.present_classes);
    setSubjectTarget(rec.target_percentage);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        subject,
        subject_code: subjectCode,
        total_classes: Number(totalClasses),
        present_classes: Number(presentClasses),
        target_percentage: Number(subjectTarget),
      };
      if (editing) {
        await apiRequest(`/attendance/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Attendance record updated.');
      } else {
        await apiRequest('/attendance', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Subject added to attendance tracker.');
      }
      setModalOpen(false);
      await loadAttendance(targetInput);
      await onRefreshDashboard();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/attendance/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadAttendance(targetInput);
      await onRefreshDashboard();
      onNotify('success', 'Attendance subject deleted.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Smart Attendance Tracker</h2>
          <p className="text-xs text-slate-400">
            Track subject-wise attendance and compute minimum consecutive classes needed to hit your target.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2.5 text-xs font-semibold text-white shadow-glow"
        >
          <Plus className="h-4 w-4" />
          Add Subject
        </button>
      </div>

      {/* Overall Summary & Target Calculator Bar */}
      <div className="grid gap-5 lg:grid-cols-12">
        {overall && (
          <GlassCard className="lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-xs font-medium text-slate-400">Overall Attendance</span>
                <div className="mt-1 flex items-baseline gap-3">
                  <span className="font-display text-3xl font-bold text-white">
                    {overall.percentage}%
                  </span>
                  <span className="text-xs text-slate-400">
                    {overall.present_classes} Present / {overall.total_classes} Total ({overall.absent_classes} Absent)
                  </span>
                </div>
              </div>
              <Badge variant={overall.percentage >= targetInput ? 'emerald' : 'rose'}>
                {overall.percentage >= targetInput
                  ? `Above ${targetInput}% Target`
                  : `Need ${overall.classes_needed} consecutive classes`}
              </Badge>
            </div>
            <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full transition-all ${
                  overall.percentage >= targetInput
                    ? 'bg-gradient-to-r from-emerald-500 to-cyan-400'
                    : 'bg-gradient-to-r from-rose-500 to-amber-500'
                }`}
                style={{ width: `${Math.min(100, overall.percentage)}%` }}
              />
            </div>
            <p className="mt-2.5 text-[11px] text-slate-400">
              Formula: (Present Classes / Total Classes) × 100 • {overall.assumptions}
            </p>
          </GlassCard>
        )}

        <GlassCard className="lg:col-span-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Calculator className="h-4 w-4 text-cyan-400" />
            Target Attendance Calculator
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Adjust your target threshold to dynamically recalculate recovery classes for every subject.
          </p>
          <div className="mt-4 flex items-center gap-4">
            <label htmlFor="target-attendance-slider" className="sr-only">
              Target attendance percentage
            </label>
            <input
              id="target-attendance-slider"
              type="range"
              min={50}
              max={95}
              step={1}
              value={targetInput}
              onChange={(e) => setTargetInput(Number(e.target.value))}
              className="flex-1 accent-violet-500"
            />
            <span className="w-16 rounded-xl border border-violet-500/40 bg-violet-500/15 py-1.5 text-center font-mono text-sm font-bold text-violet-200">
              {targetInput}%
            </span>
          </div>
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-[11px] text-slate-400">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <span>
              Assumes equal class weight and attending consecutive upcoming classes without additional absences.
            </span>
          </div>
        </GlassCard>
      </div>

      {/* Subject Cards */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="glass-surface h-44 animate-pulse rounded-2xl" />
          ))}
        </div>
      ) : records.length === 0 ? (
        <GlassCard className="py-12 text-center">
          <p className="text-sm text-slate-300">No subjects tracked yet. Add your first subject above.</p>
        </GlassCard>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {records.map((rec) => {
            const isBelow = rec.percentage < rec.target_percentage;
            return (
              <GlassCard key={rec.id} hover>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-base font-bold text-white">{rec.subject}</h3>
                      {rec.subject_code && <Badge variant="slate">{rec.subject_code}</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Present: <strong className="text-slate-200">{rec.present_classes}</strong> • Absent:{' '}
                      <strong className="text-slate-200">{rec.absent_classes}</strong> • Total:{' '}
                      <strong className="text-slate-200">{rec.total_classes}</strong>
                    </p>
                  </div>

                  <div className="text-right">
                    <div
                      className={`font-display text-2xl font-bold ${
                        isBelow ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {rec.percentage}%
                    </div>
                  </div>
                </div>

                {/* Progress Bar with target tick */}
                <div
                  role="progressbar"
                  aria-label={`${rec.subject} attendance`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(rec.percentage)}
                  className="relative mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white/10"
                >
                  <div
                    className={`h-full rounded-full transition-all ${
                      isBelow
                        ? 'bg-gradient-to-r from-rose-500 to-amber-500'
                        : 'bg-gradient-to-r from-violet-500 to-cyan-400'
                    }`}
                    style={{ width: `${Math.min(100, rec.percentage)}%` }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white/80"
                    style={{ left: `${Math.min(100, rec.target_percentage)}%` }}
                    title={`Target: ${rec.target_percentage}%`}
                  />
                </div>

                {/* Recovery / Buffer insight */}
                <div
                  className={`mt-3 rounded-xl border p-2.5 text-xs ${
                    isBelow
                      ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                      : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
                  }`}
                >
                  {rec.classes_needed > 0 ? (
                    <>
                      Attend <strong>{rec.classes_needed} consecutive class(es)</strong> to reach{' '}
                      <strong>{rec.target_percentage}%</strong> ({rec.present_classes + rec.classes_needed}/
                      {rec.total_classes + rec.classes_needed} = {rec.projected_percentage}%).
                    </>
                  ) : (
                    <>
                      On track! Safe buffer: you can miss up to{' '}
                      <strong>{rec.safe_absences} class(es)</strong> and stay ≥ {rec.target_percentage}%.
                    </>
                  )}
                </div>

                {/* Quick Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleQuickMark(rec.id, 'present')}
                      aria-label={`Mark 1 class present for ${rec.subject}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Present
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickMark(rec.id, 'absent')}
                      aria-label={`Mark 1 class absent for ${rec.subject}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      Absent
                    </button>
                  </div>

                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(rec)}
                      className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10"
                      aria-label={`Edit attendance for ${rec.subject}`}
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(rec)}
                      className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300"
                      aria-label={`Delete subject ${rec.subject}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}

      {/* Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Attendance Record' : 'Add Subject Attendance'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="att-subject" className="mb-1 block text-xs text-slate-300">
                Subject Name
              </label>
              <input
                id="att-subject"
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Mathematics"
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder-slate-400"
              />
            </div>
            <div>
              <label htmlFor="att-code" className="mb-1 block text-xs text-slate-300">
                Course Code
              </label>
              <input
                id="att-code"
                type="text"
                value={subjectCode}
                onChange={(e) => setSubjectCode(e.target.value)}
                placeholder="e.g., MA301"
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder-slate-400"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="att-present" className="mb-1 block text-xs text-slate-300">
                Present Classes
              </label>
              <input
                id="att-present"
                type="number"
                min={0}
                max={totalClasses}
                required
                value={presentClasses}
                onChange={(e) => setPresentClasses(Number(e.target.value))}
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label htmlFor="att-total" className="mb-1 block text-xs text-slate-300">
                Total Classes
              </label>
              <input
                id="att-total"
                type="number"
                min={0}
                required
                value={totalClasses}
                onChange={(e) => setTotalClasses(Number(e.target.value))}
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label htmlFor="att-target" className="mb-1 block text-xs text-slate-300">
                Target %
              </label>
              <input
                id="att-target"
                type="number"
                min={50}
                max={100}
                required
                value={subjectTarget}
                onChange={(e) => setSubjectTarget(Number(e.target.value))}
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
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
              {editing ? 'Save Record' : 'Add Subject'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Subject Attendance"
        description={
          deleteTarget
            ? `Delete attendance tracking for "${deleteTarget.subject}"?`
            : ''
        }
      />
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Edit3, Plus, Search, Trash2 } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { GlassCard } from '../components/ui/GlassCard';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { apiRequest } from '../lib/api';
import type { Assignment } from '../types';

interface AssignmentsPageProps {
  onRefreshDashboard: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const FILTERS = ['all', 'pending', 'completed', 'overdue'] as const;

export function AssignmentsPage({ onRefreshDashboard, onNotify }: AssignmentsPageProps) {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Assignment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Assignment | null>(null);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [status, setStatus] = useState<'pending' | 'completed'>('pending');
  const [description, setDescription] = useState('');

  const loadAssignments = useCallback(async () => {
    try {
      setLoading(true);
      const data = await apiRequest<{ assignments: Assignment[] }>(`/assignments?filter=${filter}`);
      setAssignments(data.assignments);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [filter, onNotify]);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  const openCreateModal = () => {
    setEditing(null);
    setTitle('');
    setSubject('');
    setDueDate(new Date().toISOString().slice(0, 10));
    setPriority('medium');
    setStatus('pending');
    setDescription('');
    setModalOpen(true);
  };

  const openEditModal = (item: Assignment) => {
    setEditing(item);
    setTitle(item.title);
    setSubject(item.subject);
    setDueDate(item.due_date);
    setPriority(item.priority);
    setStatus(item.status);
    setDescription(item.description || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { title, subject, due_date: dueDate, priority, status, description };
      if (editing) {
        await apiRequest(`/assignments/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Assignment updated.');
      } else {
        await apiRequest('/assignments', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Assignment created.');
      }
      setModalOpen(false);
      await loadAssignments();
      await onRefreshDashboard();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item: Assignment) => {
    try {
      await apiRequest(`/assignments/${item.id}/toggle`, { method: 'PATCH' });
      await loadAssignments();
      await onRefreshDashboard();
      onNotify(
        'success',
        item.status === 'completed' ? 'Marked as pending.' : 'Marked as completed!'
      );
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiRequest(`/assignments/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadAssignments();
      await onRefreshDashboard();
      onNotify('success', 'Assignment deleted.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const visible = assignments.filter((a) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      a.title.toLowerCase().includes(q) ||
      a.subject.toLowerCase().includes(q) ||
      (a.description || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Smart Assignment Manager</h2>
          <p className="text-xs text-slate-400">
            Track deadlines, priorities, and completion — synced directly with CampusPilot AI Agent.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2.5 text-xs font-semibold text-white shadow-glow transition hover:brightness-110"
        >
          <Plus className="h-4 w-4" />
          New Assignment
        </button>
      </div>

      {/* Filters & Search */}
      <GlassCard padding="p-3.5" className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter assignments">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                filter === f
                  ? 'bg-violet-600/30 text-white border border-violet-500/40'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <label htmlFor="assignments-search" className="sr-only">
            Filter assignments by title or subject
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
          />
          <input
            id="assignments-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by title or subject..."
            className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-400 focus:border-violet-500 focus:outline-none"
          />
        </div>
      </GlassCard>

      {/* Assignment Cards */}
      {loading ? (
        <div role="status" aria-busy="true" aria-label="Loading assignments" className="grid gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="glass-surface h-20 animate-pulse rounded-2xl" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <GlassCard className="py-12 text-center">
          <p className="text-sm font-medium text-slate-300">No assignments match this filter.</p>
          <p className="mt-1 text-xs text-slate-400">
            Create one above or ask the AI Agent: &quot;Add a Python assignment due Friday.&quot;
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-3">
          {visible.map((item) => (
            <GlassCard key={item.id} hover padding="p-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <button
                    type="button"
                    onClick={() => handleToggle(item)}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                      item.status === 'completed'
                        ? 'border-emerald-500 bg-emerald-500 text-white'
                        : 'border-slate-500 hover:border-violet-400'
                    }`}
                    aria-label={
                      item.status === 'completed'
                        ? `Mark "${item.title}" as pending`
                        : `Mark "${item.title}" as completed`
                    }
                    aria-pressed={item.status === 'completed'}
                  >
                    {item.status === 'completed' && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                  </button>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3
                        className={`text-sm font-semibold ${
                          item.status === 'completed'
                            ? 'text-slate-400 line-through'
                            : 'text-white'
                        }`}
                      >
                        {item.title}
                      </h3>
                      <Badge variant="cyan">{item.subject}</Badge>
                      <Badge
                        variant={
                          item.priority === 'high'
                            ? 'rose'
                            : item.priority === 'medium'
                              ? 'amber'
                              : 'slate'
                        }
                      >
                        {item.priority}
                      </Badge>
                      <Badge
                        variant={
                          item.status === 'completed'
                            ? 'emerald'
                            : item.is_overdue
                              ? 'rose'
                              : item.days_remaining <= 1
                                ? 'amber'
                                : 'purple'
                        }
                      >
                        {item.deadline_label}
                      </Badge>
                    </div>
                    {item.description && (
                      <p className="mt-1.5 text-xs text-slate-400">{item.description}</p>
                    )}
                    <p className="mt-1 font-mono text-[11px] text-slate-400">Due: {item.due_date}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
                    aria-label={`Edit assignment "${item.title}"`}
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300"
                    aria-label={`Delete assignment "${item.title}"`}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Assignment' : 'Create Assignment'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="assign-title" className="mb-1 block text-xs font-medium text-slate-300">
              Title
            </label>
            <input
              id="assign-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Graph Algorithms Lab Report"
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm text-white placeholder-slate-400 focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="assign-subject" className="mb-1 block text-xs font-medium text-slate-300">
                Subject
              </label>
              <input
                id="assign-subject"
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Data Structures"
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm text-white placeholder-slate-400 focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="assign-due" className="mb-1 block text-xs font-medium text-slate-300">
                Due Date
              </label>
              <input
                id="assign-due"
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="assign-priority" className="mb-1 block text-xs font-medium text-slate-300">
                Priority
              </label>
              <select
                id="assign-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'low' | 'medium' | 'high')}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label htmlFor="assign-status" className="mb-1 block text-xs font-medium text-slate-300">
                Status
              </label>
              <select
                id="assign-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as 'pending' | 'completed')}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              >
                <option value="pending">Pending</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="assign-desc" className="mb-1 block text-xs font-medium text-slate-300">
              Description
            </label>
            <textarea
              id="assign-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Notes, deliverables, or rubric requirements..."
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm text-white placeholder-slate-400 focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2 text-xs font-semibold text-white shadow-glow disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Assignment'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Delete Assignment"
        description={
          deleteTarget
            ? `Are you sure you want to permanently delete "${deleteTarget.title}" (${deleteTarget.subject})?`
            : ''
        }
      />
    </div>
  );
}

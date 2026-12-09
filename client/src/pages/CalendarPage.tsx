import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Edit3, MapPin, Plus, Trash2 } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { GlassCard } from '../components/ui/GlassCard';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { apiRequest } from '../lib/api';
import type { CalendarEvent } from '../types';

const CATEGORY_META: Record<
  CalendarEvent['category'],
  { label: string; badge: 'rose' | 'cyan' | 'purple' | 'amber' | 'emerald'; dot: string }
> = {
  exam: { label: 'Exam', badge: 'rose', dot: 'bg-rose-400' },
  study_session: { label: 'Study Session', badge: 'cyan', dot: 'bg-cyan-400' },
  college_event: { label: 'College Event', badge: 'purple', dot: 'bg-violet-400' },
  reminder: { label: 'Reminder', badge: 'amber', dot: 'bg-amber-400' },
  assignment: { label: 'Assignment Due', badge: 'emerald', dot: 'bg-emerald-400' },
};

interface CalendarPageProps {
  onRefreshDashboard: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function CalendarPage({ onRefreshDashboard, onNotify }: CalendarPageProps) {
  const [combined, setCombined] = useState<CalendarEvent[]>([]);
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CalendarEvent | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'exam' | 'study_session' | 'college_event' | 'reminder'>(
    'study_session'
  );
  const [eventDate, setEventDate] = useState('');
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('19:00');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');

  const loadCalendar = useCallback(async () => {
    try {
      setLoading(true);
      const data = await apiRequest<{ combined: CalendarEvent[] }>('/calendar');
      setCombined(data.combined);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const openCreate = (dateStr = selectedDate) => {
    setEditing(null);
    setTitle('');
    setCategory('study_session');
    setEventDate(dateStr);
    setStartTime('18:00');
    setEndTime('19:00');
    setLocation('');
    setDescription('');
    setModalOpen(true);
  };

  const openEdit = (ev: CalendarEvent) => {
    if (ev.source_type === 'assignment') return;
    setEditing(ev);
    setTitle(ev.title);
    setCategory(ev.category as 'exam' | 'study_session' | 'college_event' | 'reminder');
    setEventDate(ev.event_date);
    setStartTime(ev.start_time || '09:00');
    setEndTime(ev.end_time || '10:00');
    setLocation(ev.location || '');
    setDescription(ev.description || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        title,
        category,
        event_date: eventDate,
        start_time: startTime,
        end_time: endTime,
        location,
        description,
      };
      if (editing && editing.source_id) {
        await apiRequest(`/calendar/${editing.source_id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Calendar event updated.');
      } else {
        await apiRequest('/calendar', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Calendar event added.');
      }
      setModalOpen(false);
      await loadCalendar();
      await onRefreshDashboard();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget?.source_id) return;
    try {
      await apiRequest(`/calendar/${deleteTarget.source_id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadCalendar();
      await onRefreshDashboard();
      onNotify('success', 'Calendar event deleted.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  // Month grid calculation
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayISO = new Date().toISOString().slice(0, 10);

  const cells: (string | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    cells.push(iso);
  }

  const eventsForSelectedDate = combined.filter((e) => e.event_date === selectedDate);
  const upcomingList = combined.filter((e) => e.event_date >= todayISO).slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Smart Campus Calendar</h2>
          <p className="text-xs text-slate-400">
            Unified view of exams, assignment deadlines, study sessions, college events, and reminders.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreate()}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2.5 text-xs font-semibold text-white shadow-glow"
        >
          <Plus className="h-4 w-4" />
          Add Event
        </button>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Month Grid */}
        <GlassCard className="xl:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-white">
              {currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDate(now.toISOString().slice(0, 10));
                }}
                className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setCurrentMonth(new Date(year, month - 1, 1))}
                className="rounded-xl border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentMonth(new Date(year, month + 1, 1))}
                className="rounded-xl border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1.5">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {cells.map((iso, idx) => {
              if (!iso) {
                return <div key={`empty-${idx}`} className="h-20 rounded-xl bg-white/[0.01]" />;
              }
              const dayEvents = combined.filter((e) => e.event_date === iso);
              const isSelected = iso === selectedDate;
              const isToday = iso === todayISO;
              const dayNum = Number(iso.slice(8));

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setSelectedDate(iso)}
                  aria-label={`${iso}, ${dayEvents.length} event${dayEvents.length === 1 ? '' : 's'}`}
                  aria-pressed={isSelected}
                  className={`flex h-20 flex-col justify-between rounded-xl border p-2 text-left transition ${
                    isSelected
                      ? 'border-violet-500 bg-violet-500/15'
                      : isToday
                        ? 'border-cyan-500/50 bg-cyan-500/10'
                        : 'border-white/5 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.05]'
                  }`}
                >
                  <span
                    className={`text-xs font-semibold ${
                      isToday ? 'text-cyan-300' : isSelected ? 'text-white' : 'text-slate-300'
                    }`}
                  >
                    {dayNum}
                  </span>
                  <div className="space-y-0.5 overflow-hidden">
                    {dayEvents.slice(0, 2).map((ev) => (
                      <div key={String(ev.id)} className="flex items-center gap-1 truncate text-[10px] text-slate-200">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            CATEGORY_META[ev.category]?.dot || 'bg-slate-400'
                          }`}
                        />
                        <span className="truncate">{ev.title}</span>
                      </div>
                    ))}
                    {dayEvents.length > 2 && (
                      <div className="text-[9px] text-violet-300">+{dayEvents.length - 2} more</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </GlassCard>

        {/* Right: Selected Date + Upcoming Events */}
        <div className="space-y-5 xl:col-span-4">
          <GlassCard>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-white">Events on {selectedDate}</h3>
              <button
                type="button"
                onClick={() => openCreate(selectedDate)}
                className="text-xs font-semibold text-cyan-400 hover:text-cyan-300"
              >
                + Add
              </button>
            </div>
            {loading ? (
              <p className="text-xs text-slate-400">Loading...</p>
            ) : eventsForSelectedDate.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">No events on this date.</p>
            ) : (
              <div className="space-y-2.5">
                {eventsForSelectedDate.map((ev) => {
                  const meta = CATEGORY_META[ev.category] || CATEGORY_META.reminder;
                  return (
                    <div
                      key={String(ev.id)}
                      className="rounded-xl border border-white/10 bg-white/[0.03] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Badge variant={meta.badge}>{meta.label}</Badge>
                        {ev.source_type === 'calendar_event' && (
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(ev)}
                              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                            >
                              <Edit3 className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(ev)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs font-semibold text-white">{ev.title}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                        {ev.start_time} {ev.end_time && ev.end_time !== ev.start_time ? `– ${ev.end_time}` : ''}
                      </p>
                      {ev.location && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                          <MapPin className="h-3 w-3 text-violet-400" />
                          {ev.location}
                        </p>
                      )}
                      {ev.description && (
                        <p className="mt-1 text-[11px] text-slate-400">{ev.description}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </GlassCard>

          <GlassCard>
            <h3 className="mb-3 font-display text-sm font-bold text-white">Upcoming Schedule</h3>
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {upcomingList.map((ev) => {
                const meta = CATEGORY_META[ev.category] || CATEGORY_META.reminder;
                return (
                  <button
                    key={String(ev.id)}
                    type="button"
                    onClick={() => setSelectedDate(ev.event_date)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2 text-left hover:bg-white/[0.05]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-100">{ev.title}</p>
                      <p className="text-[10px] text-slate-400">
                        {ev.event_date} • {meta.label}
                      </p>
                    </div>
                    <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`} />
                  </button>
                );
              })}
            </div>
          </GlassCard>
        </div>
      </div>

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Calendar Event' : 'Add Calendar Event'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-slate-300">Event Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Mathematics Study Session"
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Category</label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as 'exam' | 'study_session' | 'college_event' | 'reminder')
                }
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white"
              >
                <option value="exam">Examination</option>
                <option value="study_session">Study Session</option>
                <option value="college_event">College Event</option>
                <option value="reminder">Personal Reminder</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Date</label>
              <input
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Start</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">End</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Location</label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Hall / Online"
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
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
              {editing ? 'Save Event' : 'Add Event'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Calendar Event"
        description={
          deleteTarget ? `Delete "${deleteTarget.title}" on ${deleteTarget.event_date}?` : ''
        }
      />
    </div>
  );
}

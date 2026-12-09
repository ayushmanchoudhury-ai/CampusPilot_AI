import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Edit3, MapPin, Plus, Radio, Trash2, User } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { GlassCard } from '../components/ui/GlassCard';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { apiRequest } from '../lib/api';
import type { TimetableEntry } from '../types';

const DAYS: TimetableEntry['day_of_week'][] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

interface TimetablePageProps {
  onRefreshDashboard: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function TimetablePage({ onRefreshDashboard, onNotify }: TimetablePageProps) {
  const [scheduleByDay, setScheduleByDay] = useState<Record<string, TimetableEntry[]>>({});
  const [todayName, setTodayName] = useState('Monday');
  const [currentClass, setCurrentClass] = useState<TimetableEntry | null>(null);
  const [nextClass, setNextClass] = useState<TimetableEntry | null>(null);
  const [selectedDay, setSelectedDay] = useState<string>('All');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TimetableEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TimetableEntry | null>(null);

  const [dayOfWeek, setDayOfWeek] = useState<TimetableEntry['day_of_week']>('Monday');
  const [subject, setSubject] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [classroom, setClassroom] = useState('');
  const [facultyName, setFacultyName] = useState('');

  const loadTimetable = useCallback(async () => {
    try {
      setLoading(true);
      const data = await apiRequest<{
        scheduleByDay: Record<string, TimetableEntry[]>;
        todayName: string;
        currentClass: TimetableEntry | null;
        nextClass: TimetableEntry | null;
      }>('/timetable');
      setScheduleByDay(data.scheduleByDay);
      setTodayName(data.todayName);
      setCurrentClass(data.currentClass);
      setNextClass(data.nextClass);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadTimetable();
  }, [loadTimetable]);

  const openCreate = (day: TimetableEntry['day_of_week'] = 'Monday') => {
    setEditing(null);
    setDayOfWeek(day);
    setSubject('');
    setStartTime('09:00');
    setEndTime('10:00');
    setClassroom('');
    setFacultyName('');
    setModalOpen(true);
  };

  const openEdit = (entry: TimetableEntry) => {
    setEditing(entry);
    setDayOfWeek(entry.day_of_week);
    setSubject(entry.subject);
    setStartTime(entry.start_time);
    setEndTime(entry.end_time);
    setClassroom(entry.classroom || '');
    setFacultyName(entry.faculty_name || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        day_of_week: dayOfWeek,
        subject,
        start_time: startTime,
        end_time: endTime,
        classroom,
        faculty_name: facultyName,
      };
      if (editing) {
        await apiRequest(`/timetable/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Timetable class updated.');
      } else {
        await apiRequest('/timetable', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Class added to timetable.');
      }
      setModalOpen(false);
      await loadTimetable();
      await onRefreshDashboard();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/timetable/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadTimetable();
      await onRefreshDashboard();
      onNotify('success', 'Class removed from timetable.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const visibleDays = selectedDay === 'All' ? DAYS : DAYS.filter((d) => d === selectedDay);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Smart Weekly Timetable</h2>
          <p className="text-xs text-slate-400">
            Monday to Saturday class schedule with live class detection and upcoming reminders.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreate()}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2.5 text-xs font-semibold text-white shadow-glow transition hover:brightness-110"
        >
          <Plus className="h-4 w-4" />
          Add Class
        </button>
      </div>

      {/* Live & Upcoming Class Banner */}
      {(currentClass || nextClass) && (
        <div className="grid gap-4 md:grid-cols-2">
          {currentClass && (
            <GlassCard className="border-cyan-400/40 bg-cyan-500/10">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  <Radio className="h-4 w-4 animate-pulse" />
                  Current Class ({todayName})
                </span>
                <Badge variant="cyan">
                  {currentClass.start_time} – {currentClass.end_time}
                </Badge>
              </div>
              <h3 className="mt-2 font-display text-base font-bold text-white">{currentClass.subject}</h3>
              <p className="mt-1 text-xs text-slate-300">
                {currentClass.classroom || 'Room TBA'} • {currentClass.faculty_name || 'Faculty'}
              </p>
            </GlassCard>
          )}
          {nextClass && (
            <GlassCard className="border-violet-400/40 bg-violet-500/10">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300">
                  <Clock className="h-4 w-4" />
                  Upcoming Next ({todayName})
                </span>
                <Badge variant="purple">
                  {nextClass.minutes_until_start !== undefined && nextClass.minutes_until_start > 0
                    ? `In ${nextClass.minutes_until_start} mins`
                    : nextClass.start_time}
                </Badge>
              </div>
              <h3 className="mt-2 font-display text-base font-bold text-white">{nextClass.subject}</h3>
              <p className="mt-1 text-xs text-slate-300">
                {nextClass.start_time} – {nextClass.end_time} • {nextClass.classroom || 'Room TBA'}
              </p>
            </GlassCard>
          )}
        </div>
      )}

      {/* Day Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedDay('All')}
          className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
            selectedDay === 'All'
              ? 'border border-violet-500/40 bg-violet-600/25 text-white'
              : 'border border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
          }`}
        >
          Full Week (Mon–Sat)
        </button>
        {DAYS.map((day) => (
          <button
            key={day}
            type="button"
            onClick={() => setSelectedDay(day)}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              selectedDay === day
                ? 'border border-cyan-500/40 bg-cyan-500/20 text-white'
                : 'border border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
            }`}
          >
            {day} {day === todayName ? '• Today' : ''}
          </button>
        ))}
      </div>

      {/* Timetable Grid */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass-surface h-48 animate-pulse rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {visibleDays.map((day) => {
            const entries = scheduleByDay[day] || [];
            const isToday = day === todayName;
            return (
              <GlassCard
                key={day}
                className={isToday ? 'border-cyan-500/35 shadow-glow-cyan' : ''}
              >
                <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-sm font-bold text-white">{day}</h3>
                    {isToday && <Badge variant="cyan">Today</Badge>}
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreate(day)}
                    aria-label={`Add class on ${day}`}
                    className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                    title={`Add class on ${day}`}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                {entries.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">No classes scheduled.</p>
                ) : (
                  <div className="space-y-2.5">
                    {entries.map((entry) => (
                      <div
                        key={entry.id}
                        className={`rounded-xl border p-3 transition ${
                          entry.time_state === 'current'
                            ? 'border-cyan-400/50 bg-cyan-500/15'
                            : 'border-white/10 bg-white/[0.03]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-semibold text-cyan-300">
                                {entry.start_time} – {entry.end_time}
                              </span>
                              {entry.time_state === 'current' && <Badge variant="cyan">Live</Badge>}
                            </div>
                            <h4 className="mt-1 text-xs font-semibold text-white">{entry.subject}</h4>
                          </div>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(entry)}
                              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                              aria-label="Edit class"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(entry)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                              aria-label="Delete class"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-400">
                          {entry.classroom && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3 text-violet-400" />
                              {entry.classroom}
                            </span>
                          )}
                          {entry.faculty_name && (
                            <span className="inline-flex items-center gap-1">
                              <User className="h-3 w-3 text-cyan-400" />
                              {entry.faculty_name}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </GlassCard>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Timetable Entry' : 'Add Timetable Class'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Day of Week</label>
              <select
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(e.target.value as TimetableEntry['day_of_week'])}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white"
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Subject</label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Operating Systems"
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Start Time</label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">End Time</label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0b1021] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Classroom</label>
              <input
                type="text"
                value={classroom}
                onChange={(e) => setClassroom(e.target.value)}
                placeholder="e.g., LH-204"
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Faculty Name</label>
              <input
                type="text"
                value={facultyName}
                onChange={(e) => setFacultyName(e.target.value)}
                placeholder="e.g., Dr. Priya Nair"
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
              {editing ? 'Save Changes' : 'Add Class'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Timetable Class"
        description={
          deleteTarget
            ? `Remove ${deleteTarget.subject} (${deleteTarget.day_of_week} ${deleteTarget.start_time}) from your timetable?`
            : ''
        }
      />
    </div>
  );
}

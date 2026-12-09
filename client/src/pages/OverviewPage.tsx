import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowUpRight,
  BellRing,
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  GraduationCap,
  Send,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '../components/ui/Badge';
import { GlassCard } from '../components/ui/GlassCard';
import { apiRequest } from '../lib/api';
import type { DashboardData, NavTab } from '../types';

interface OverviewPageProps {
  dashboard: DashboardData | null;
  loading: boolean;
  onNavigate: (tab: NavTab) => void;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function OverviewPage({
  dashboard,
  loading,
  onNavigate,
  onRefresh,
  onNotify,
}: OverviewPageProps) {
  const [quickPrompt, setQuickPrompt] = useState('');
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickResult, setQuickResult] = useState<string | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);

  const handleQuickAiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPrompt.trim() || quickLoading) return;
    setQuickLoading(true);
    setQuickResult(null);
    setQuickError(null);
    try {
      const res = await apiRequest<{
        assistantMessage: { content: string };
        mutated: boolean;
      }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: quickPrompt.trim() }),
      });
      setQuickResult(res.assistantMessage.content);
      setQuickPrompt('');
      if (res.mutated) {
        await onRefresh();
        onNotify('success', 'CampusPilot AI updated your dashboard.');
      }
    } catch (err) {
      const msg = (err as Error).message;
      setQuickError(msg);
      onNotify('error', msg);
    } finally {
      setQuickLoading(false);
    }
  };

  const toggleAssignmentQuick = async (id: number) => {
    try {
      await apiRequest(`/assignments/${id}/toggle`, { method: 'PATCH' });
      await onRefresh();
      onNotify('success', 'Assignment status updated.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  if (loading || !dashboard) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="glass-surface h-32 animate-pulse rounded-2xl" />
        ))}
      </div>
    );
  }

  const { stats } = dashboard;

  const kpiCards = [
    {
      label: 'Overall Attendance',
      value: `${stats.overallAttendance}%`,
      sub:
        stats.subjectsBelowTarget > 0
          ? `${stats.subjectsBelowTarget} subject(s) below target`
          : 'All subjects on track',
      icon: UserCheck,
      accent: stats.overallAttendance >= 75 ? 'text-emerald-400' : 'text-amber-400',
      tab: 'attendance' as NavTab,
    },
    {
      label: 'Pending Assignments',
      value: String(stats.pendingAssignmentsCount),
      sub:
        stats.overdueAssignmentsCount > 0
          ? `${stats.overdueAssignmentsCount} overdue • ${stats.completionRate}% done`
          : `${stats.completionRate}% completion rate`,
      icon: CheckCircle2,
      accent: stats.overdueAssignmentsCount > 0 ? 'text-rose-400' : 'text-violet-400',
      tab: 'assignments' as NavTab,
    },
    {
      label: 'Upcoming Exams',
      value: String(stats.upcomingExamsCount),
      sub: dashboard.upcomingExams[0]
        ? `Next: ${dashboard.upcomingExams[0].event_date}`
        : 'No exams scheduled',
      icon: GraduationCap,
      accent: 'text-cyan-400',
      tab: 'calendar' as NavTab,
    },
    {
      label: 'Weekly Study Hours',
      value: `${stats.weeklyStudyHours}h`,
      sub: `of ${stats.plannedWeeklyHours}h planned this week`,
      icon: Clock,
      accent: 'text-indigo-400',
      tab: 'study-planner' as NavTab,
    },
    {
      label: 'Productivity Score',
      value: `${stats.productivityScore}`,
      sub: 'Live composite index / 100',
      icon: Flame,
      accent: 'text-amber-300',
      tab: 'analytics' as NavTab,
    },
  ];

  return (
    <div className="min-w-0 space-y-6">
      {/* Quick AI Command Strip */}
      <GlassCard className="border-violet-500/25 bg-gradient-to-r from-violet-950/40 via-[#0d1326]/90 to-cyan-950/30">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-cyan-500 shadow-glow">
              <Bot className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-white">
                CampusPilot AI Quick Command
              </h2>
              <p className="text-xs text-slate-400">
                Execute actions directly from Overview — add tasks, check 75% attendance, or build a study plan.
              </p>
            </div>
          </div>

          <form onSubmit={handleQuickAiSubmit} className="flex flex-1 gap-2 lg:max-w-xl">
            <label htmlFor="overview-quick-command" className="sr-only">
              CampusPilot AI Quick Command
            </label>
            <input
              id="overview-quick-command"
              type="text"
              value={quickPrompt}
              onChange={(e) => setQuickPrompt(e.target.value)}
              placeholder='Try: "Add a Python assignment due Friday" or "Plan my study schedule"'
              className="flex-1 rounded-xl border border-white/15 bg-black/30 px-3.5 py-2 text-xs text-white placeholder-slate-400 focus:border-violet-500 focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              disabled={!quickPrompt.trim() || quickLoading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2 text-xs font-semibold text-white shadow-glow transition hover:brightness-110 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {quickLoading ? 'Running...' : 'Run'}
            </button>
          </form>
        </div>

        {quickResult && (
          <div
            role="status"
            aria-live="polite"
            className="mt-3 flex items-start justify-between gap-3 rounded-xl border border-cyan-500/25 bg-black/35 p-3 text-xs text-slate-200"
          >
            <div className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
              <div className="whitespace-pre-line leading-relaxed">{quickResult}</div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="shrink-0 text-[11px] font-semibold text-violet-300 hover:text-violet-200"
            >
              Open Agent →
            </button>
          </div>
        )}

        {quickError && (
          <div
            role="alert"
            className="mt-3 flex items-start justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-100"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <div className="leading-relaxed">{quickError}</div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="shrink-0 text-[11px] font-semibold text-rose-200 hover:text-white"
            >
              Open Agent →
            </button>
          </div>
        )}
      </GlassCard>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {kpiCards.map((card, i) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
            >
              <GlassCard
                hover
                role="button"
                tabIndex={0}
                aria-label={`${card.label}: ${card.value}. ${card.sub}`}
                onClick={() => onNavigate(card.tab)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onNavigate(card.tab);
                  }
                }}
                className="cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-400">{card.label}</span>
                  <Icon className={`h-4 w-4 ${card.accent}`} aria-hidden="true" />
                </div>
                <div className="mt-3 font-display text-2xl font-bold tracking-tight text-white">
                  {card.value}
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="truncate">{card.sub}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                </div>
              </GlassCard>
            </motion.div>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        <GlassCard>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Subject-wise Attendance vs 75% Target
              </h3>
              <p className="text-xs text-slate-400">Computed from stored class records</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs font-medium text-violet-400 hover:text-violet-300"
            >
              Manage →
            </button>
          </div>
          <div
            className="h-60 min-w-0 overflow-hidden"
            role="img"
            aria-label="Bar chart of subject-wise attendance against 75 percent target"
          >
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={dashboard.analytics.attendanceChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="subject" stroke="#94a3b8" fontSize={11} />
                <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={11} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1021',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <ReferenceLine y={75} stroke="#f59e0b" strokeDasharray="4 4" />
                <Bar dataKey="percentage" radius={[6, 6, 0, 0]}>
                  {dashboard.analytics.attendanceChart.map((entry, idx) => (
                    <Cell
                      key={`cell-${idx}`}
                      fill={entry.percentage >= entry.target ? '#06b6d4' : '#f43f5e'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Weekly Study Hours (Planned vs Completed)
              </h3>
              <p className="text-xs text-slate-400">Real study sessions logged this week</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('study-planner')}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              Planner →
            </button>
          </div>
          <div
            className="h-60 min-w-0 overflow-hidden"
            role="img"
            aria-label="Area chart of weekly planned versus completed study hours"
          >
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={dashboard.analytics.studyHoursByDay}>
                <defs>
                  <linearGradient id="plannedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="completedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="day" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} unit="h" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1021',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="plannedHours"
                  name="Planned (h)"
                  stroke="#8b5cf6"
                  fill="url(#plannedGrad)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="completedHours"
                  name="Completed (h)"
                  stroke="#06b6d4"
                  fill="url(#completedGrad)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>

      {/* Bottom 3-Column Operational Widgets */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Upcoming Deadlines */}
        <GlassCard>
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">Upcoming Deadlines</h3>
            <button
              type="button"
              onClick={() => onNavigate('assignments')}
              className="text-xs font-medium text-violet-400 hover:text-violet-300"
            >
              View All
            </button>
          </div>
          {dashboard.upcomingDeadlines.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">No pending assignments.</p>
          ) : (
            <div className="space-y-2.5">
              {dashboard.upcomingDeadlines.map((a) => (
                <div
                  key={a.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3"
                >
                  <button
                    type="button"
                    onClick={() => toggleAssignmentQuick(a.id)}
                    aria-label={`Mark "${a.title}" as completed`}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border border-slate-500 transition hover:border-violet-400"
                    title="Mark completed"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-100">{a.title}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {a.subject} • {a.due_date}
                    </p>
                  </div>
                  <Badge variant={a.is_overdue ? 'rose' : a.days_remaining <= 1 ? 'amber' : 'purple'}>
                    {a.deadline_label}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        {/* Today's Timetable */}
        <GlassCard>
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">
              Today&apos;s Timetable ({dashboard.todayDayName})
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('timetable')}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              Full Week
            </button>
          </div>
          {dashboard.todayTimetable.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Calendar className="mb-2 h-6 w-6 text-slate-500" />
              <p className="text-xs text-slate-400">No classes scheduled for {dashboard.todayDayName}.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {dashboard.todayTimetable.map((c) => (
                <div
                  key={c.id}
                  className={`rounded-xl border p-3 ${
                    c.time_state === 'current'
                      ? 'border-cyan-400/50 bg-cyan-500/10'
                      : 'border-white/10 bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-medium text-cyan-300">
                      {c.start_time} – {c.end_time}
                    </span>
                    {c.time_state === 'current' ? (
                      <Badge variant="cyan">Live Now</Badge>
                    ) : c.time_state === 'completed' ? (
                      <Badge variant="slate">Done</Badge>
                    ) : (
                      <Badge variant="purple">Upcoming</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs font-semibold text-white">{c.subject}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {c.classroom || 'Room TBA'} • {c.faculty_name || 'Faculty'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        {/* Recent Campus Notices */}
        <GlassCard>
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">Recent Campus Notices</h3>
            <button
              type="button"
              onClick={() => onNavigate('notices')}
              className="text-xs font-medium text-violet-400 hover:text-violet-300"
            >
              Intelligence
            </button>
          </div>
          <div className="space-y-2.5">
            {dashboard.recentNotices.slice(0, 4).map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onNavigate('notices')}
                className="w-full rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-violet-500/35 hover:bg-white/[0.06]"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={n.is_important ? 'amber' : 'slate'}>{n.category}</Badge>
                  <span className="text-[10px] text-slate-500">{n.posted_date}</span>
                </div>
                <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  {!n.is_read && <BellRing className="h-3 w-3 shrink-0 text-cyan-400" />}
                  <span className="truncate">{n.title}</span>
                </p>
              </button>
            ))}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}

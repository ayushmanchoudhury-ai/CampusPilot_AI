import { Award, CheckCircle2, Clock, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { GlassCard } from '../components/ui/GlassCard';
import type { DashboardData } from '../types';

export function AnalyticsPage({ dashboard }: { dashboard: DashboardData | null }) {
  if (!dashboard) {
    return <div className="glass-surface h-64 animate-pulse rounded-2xl" />;
  }

  const { stats, analytics } = dashboard;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-white">Academic Analytics</h2>
        <p className="text-xs text-slate-400">
          Every chart and score below is computed directly from your persisted academic database records.
        </p>
      </div>

      {/* Top Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <GlassCard>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Productivity Index</span>
            <TrendingUp className="h-4 w-4 text-violet-400" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-white">
            {stats.productivityScore}/100
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            40% attendance • 35% assignments • 25% study consistency
          </p>
        </GlassCard>

        <GlassCard>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Assignment Completion</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-white">
            {stats.completionRate}%
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            {stats.completedAssignmentsCount} completed / {stats.pendingAssignmentsCount} pending
          </p>
        </GlassCard>

        <GlassCard>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Study Consistency</span>
            <Clock className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-white">
            {analytics.consistencyMetrics.studyCompletionRate}%
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            {analytics.consistencyMetrics.sessionsCompleted} of {analytics.consistencyMetrics.sessionsTotal} sessions completed
          </p>
        </GlassCard>

        <GlassCard>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Overall Attendance</span>
            <Award className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-white">
            {stats.overallAttendance}%
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            {stats.subjectsBelowTarget} subject(s) needing recovery
          </p>
        </GlassCard>
      </div>

      {/* Charts Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        <GlassCard>
          <h3 className="font-display text-sm font-semibold text-white">
            Subject Attendance & 75% Threshold
          </h3>
          <p className="mb-4 text-xs text-slate-400">Actual present/total ratio per subject</p>
          <div className="h-64 min-w-0 overflow-hidden" role="img" aria-label="Bar chart showing subject-wise attendance compared to 75% target">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={analytics.attendanceChart}>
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
                <Bar dataKey="percentage" name="Attendance %" radius={[6, 6, 0, 0]}>
                  {analytics.attendanceChart.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.percentage >= entry.target ? '#06b6d4' : '#f43f5e'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard>
          <h3 className="font-display text-sm font-semibold text-white">
            Weekly Study Hours Trend
          </h3>
          <p className="mb-4 text-xs text-slate-400">Planned vs completed study hours by day</p>
          <div className="h-64 min-w-0 overflow-hidden" role="img" aria-label="Area chart comparing planned and completed weekly study hours">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={analytics.studyHoursByDay}>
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
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Area
                  type="monotone"
                  dataKey="plannedHours"
                  name="Planned Hours"
                  stroke="#8b5cf6"
                  fill="rgba(139, 92, 246, 0.2)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="completedHours"
                  name="Completed Hours"
                  stroke="#06b6d4"
                  fill="rgba(6, 182, 212, 0.25)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard>
          <h3 className="font-display text-sm font-semibold text-white">
            Subject-wise Study Allocation
          </h3>
          <p className="mb-4 text-xs text-slate-400">Hours scheduled vs completed across subjects</p>
          <div className="h-64 min-w-0 overflow-hidden" role="img" aria-label="Horizontal bar chart showing planned versus completed study hours per subject">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={analytics.subjectStudyDistribution} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis type="number" stroke="#94a3b8" fontSize={11} unit="h" />
                <YAxis type="category" dataKey="subject" width={110} stroke="#94a3b8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1021',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="plannedHours" name="Planned (h)" fill="#8b5cf6" radius={[0, 4, 4, 0]} />
                <Bar dataKey="completedHours" name="Completed (h)" fill="#10b981" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard>
          <h3 className="font-display text-sm font-semibold text-white">
            Assignments by Priority & Status
          </h3>
          <p className="mb-4 text-xs text-slate-400">Pending vs completed workload distribution</p>
          <div className="h-64 min-w-0 overflow-hidden" role="img" aria-label="Bar chart showing pending versus completed assignments by priority level">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={analytics.priorityBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="priority" stroke="#94a3b8" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1021',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="pending" name="Pending" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                <Bar dataKey="completed" name="Completed" fill="#06b6d4" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}

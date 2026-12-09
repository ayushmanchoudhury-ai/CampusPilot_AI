import React, { useState } from 'react';
import { Cpu, RotateCcw, Save, Shield, User as UserIcon } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { GlassCard } from '../components/ui/GlassCard';
import { ConfirmModal } from '../components/ui/Modal';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type { AiEngineMode, User } from '../types';

interface SettingsPageProps {
  engineMode: AiEngineMode;
  geminiModel?: string;
  onRefreshDashboard: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function SettingsPage({
  engineMode,
  geminiModel = 'gemini-3.5-flash-lite',
  onRefreshDashboard,
  onNotify,
}: SettingsPageProps) {
  const { user, setUser, logout } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [university, setUniversity] = useState(user?.university || '');
  const [major, setMajor] = useState(user?.major || '');
  const [semester, setSemester] = useState(user?.semester || '');
  const [targetAttendance, setTargetAttendance] = useState(user?.target_attendance || 75);
  const [dailyStudyGoal, setDailyStudyGoal] = useState(user?.daily_study_goal || 4);
  const [saving, setSaving] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  if (!user) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await apiRequest<{ user: User }>('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name,
          university,
          major,
          semester,
          target_attendance: Number(targetAttendance),
          daily_study_goal: Number(dailyStudyGoal),
        }),
      });
      setUser(data.user);
      await onRefreshDashboard();
      onNotify('success', 'Student profile and academic targets saved.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    setSaving(true);
    try {
      await apiRequest('/auth/reset-demo', { method: 'POST' });
      setResetConfirmOpen(false);
      await onRefreshDashboard();
      onNotify('success', 'Demo workspace restored to initial hackathon state.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const isDemoUser = user.email === 'alex.rivera@campuspilot.edu';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-white">Profile & System Settings</h2>
        <p className="text-xs text-slate-400">
          Configure your student profile, attendance goals, and inspect AI runtime configuration.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <GlassCard className="lg:col-span-7">
          <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">
            <UserIcon className="h-4 w-4 text-violet-400" />
            Student Profile & Academic Goals
          </div>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="settings-name" className="mb-1 block text-xs text-slate-300">
                  Full Name
                </label>
                <input
                  id="settings-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="settings-email" className="mb-1 block text-xs text-slate-300">
                  Email Address
                </label>
                <input
                  id="settings-email"
                  type="email"
                  disabled
                  value={user.email}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-xs text-slate-400"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="settings-university" className="mb-1 block text-xs text-slate-300">
                  University
                </label>
                <input
                  id="settings-university"
                  type="text"
                  required
                  value={university}
                  onChange={(e) => setUniversity(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="settings-major" className="mb-1 block text-xs text-slate-300">
                  Major
                </label>
                <input
                  id="settings-major"
                  type="text"
                  required
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="settings-semester" className="mb-1 block text-xs text-slate-300">
                  Semester
                </label>
                <input
                  id="settings-semester"
                  type="text"
                  required
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="settings-target-attendance" className="mb-1 block text-xs text-slate-300">
                  Default Target Attendance (%)
                </label>
                <input
                  id="settings-target-attendance"
                  type="number"
                  min={50}
                  max={100}
                  value={targetAttendance}
                  onChange={(e) => setTargetAttendance(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="settings-study-goal" className="mb-1 block text-xs text-slate-300">
                  Daily Study Goal (hours)
                </label>
                <input
                  id="settings-study-goal"
                  type="number"
                  min={0.5}
                  max={16}
                  step={0.5}
                  value={dailyStudyGoal}
                  onChange={(e) => setDailyStudyGoal(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2.5 text-xs font-semibold text-white shadow-glow disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </GlassCard>

        <div className="space-y-5 lg:col-span-5">
          <GlassCard>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Cpu className="h-4 w-4 text-cyan-400" />
                AI Runtime Status
              </div>
              <Badge
                variant={
                  engineMode === 'gemini' ? 'purple' : engineMode === 'demo' ? 'cyan' : 'amber'
                }
              >
                {engineMode === 'gemini'
                  ? `Live Gemini (${geminiModel})`
                  : engineMode === 'demo'
                    ? 'Demo AI Engine'
                    : 'Key Required'}
              </Badge>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
              {engineMode === 'gemini'
                ? `GEMINI_API_KEY is active on the backend server using model ${geminiModel}. API keys are never exposed to the browser.`
                : engineMode === 'demo'
                  ? 'ALLOW_DEMO_FALLBACK=true is set. Add GEMINI_API_KEY in .env to switch to live Google Gemini.'
                  : `GEMINI_API_KEY is currently empty in the root .env file. Add your Google Gemini API key and restart the server to activate ${geminiModel}.`}
            </p>
          </GlassCard>

          <GlassCard>
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Shield className="h-4 w-4 text-emerald-400" />
              Session & Demo Controls
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Your academic data is persisted in the database and strictly isolated to your authenticated user account.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {isDemoUser && (
                <button
                  type="button"
                  onClick={() => setResetConfirmOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Demo Workspace
                </button>
              )}
              <button
                type="button"
                onClick={logout}
                className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
              >
                Sign Out
              </button>
            </div>
          </GlassCard>
        </div>
      </div>

      <ConfirmModal
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={handleResetDemo}
        confirmLabel="Reset Demo Data"
        loading={saving}
        title="Reset Hackathon Demo Data"
        description="This will restore Alex Rivera's assignments, attendance, timetable, study plan, notices, calendar, and chat history to the clean initial demo seed."
      />
    </div>
  );
}

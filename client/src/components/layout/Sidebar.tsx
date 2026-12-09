import React, { useEffect } from 'react';
import {
  BarChart3,
  BellRing,
  Bot,
  CalendarDays,
  CheckSquare,
  Clock,
  GraduationCap,
  LayoutDashboard,
  Settings,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import type { AiEngineMode, NavTab } from '../../types';

export const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: string }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'assistant', label: 'AI Assistant', icon: Bot, badge: 'Agent' },
  { id: 'assignments', label: 'Assignments', icon: CheckSquare },
  { id: 'study-planner', label: 'Study Planner', icon: Sparkles },
  { id: 'timetable', label: 'Timetable', icon: Clock },
  { id: 'attendance', label: 'Attendance', icon: UserCheck },
  { id: 'notices', label: 'Campus Notices', icon: BellRing },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  engineMode: AiEngineMode;
  geminiModel?: string;
  pendingCount?: number;
  unreadNoticesCount?: number;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  mobileOpen,
  onCloseMobile,
  engineMode,
  geminiModel = 'gemini-3.5-flash-lite',
  pendingCount = 0,
  unreadNoticesCount = 0,
}: SidebarProps) {
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleSelect = (tab: NavTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between border-r border-white/10 bg-[#070b17]/95 px-3.5 py-5 backdrop-blur-2xl">
      <div>
        {/* Brand */}
        <div className="mb-6 flex items-center justify-between px-2">
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            aria-label="CampusPilot AI Home"
            className="flex items-center gap-3 text-left"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 via-indigo-600 to-cyan-500 shadow-glow">
              <GraduationCap className="h-5 w-5 text-white" aria-hidden="true" />
            </div>
            <div>
              <div className="font-display text-base font-bold tracking-tight text-white">
                CampusPilot <span className="text-violet-400">AI</span>
              </div>
              <div className="text-[11px] font-medium text-slate-400">Smart Campus Agent</div>
            </div>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const dynamicCount =
              item.id === 'assignments'
                ? pendingCount
                : item.id === 'notices'
                  ? unreadNoticesCount
                  : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-violet-600/25 via-indigo-600/15 to-cyan-500/10 text-white shadow-[inset_0_0_0_1px_rgba(139,92,246,0.4)]'
                    : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    aria-hidden="true"
                    className={`h-4 w-4 transition-colors ${
                      isActive ? 'text-violet-400' : 'text-slate-400 group-hover:text-slate-200'
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {item.badge && (
                  <span className="rounded-full bg-gradient-to-r from-violet-500/25 to-cyan-500/25 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-300 border border-cyan-400/25">
                    {item.badge}
                  </span>
                )}
                {!item.badge && dynamicCount > 0 && (
                  <span
                    aria-label={`${dynamicCount} ${item.id === 'assignments' ? 'pending' : 'unread'}`}
                    className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-slate-200"
                  >
                    {dynamicCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Engine Status Card */}
      <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5" aria-live="polite">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            AI Engine
          </span>
          {engineMode === 'unconfigured' ? (
            <span className="flex items-center gap-1.5 text-xs font-medium text-amber-400">
              <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
              Setup Needed
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
              Online
            </span>
          )}
        </div>
        <div className="mt-1.5 text-xs font-medium text-slate-200">
          {engineMode === 'gemini'
            ? 'Google Gemini Live API'
            : engineMode === 'demo'
              ? 'Deterministic Demo AI'
              : 'Gemini API Key Required'}
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
          {engineMode === 'gemini'
            ? `Model: ${geminiModel} • 10 tools connected.`
            : engineMode === 'demo'
              ? 'Offline demo fallback explicitly enabled.'
              : `Add GEMINI_API_KEY in .env to enable ${geminiModel}.`}
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block" aria-label="Workspace sidebar">
        {navContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw]">{navContent}</aside>
        </div>
      )}
    </>
  );
}

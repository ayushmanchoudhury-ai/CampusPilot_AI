import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Bot,
  Calendar,
  ChevronDown,
  Clock,
  LogOut,
  Menu,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { DashboardData, NavTab, User } from '../../types';

interface SearchResults {
  assignments: { id: number; title: string; subject: string; due_date: string; status: string }[];
  notices: { id: number; title: string; category: string; posted_date: string }[];
  timetable: { id: number; day_of_week: string; subject: string; start_time: string; classroom: string }[];
  events: { id: number; title: string; category: string; event_date: string }[];
}

interface HeaderProps {
  user: User;
  dashboard: DashboardData | null;
  mobileMenuOpen?: boolean;
  onOpenMobileMenu: () => void;
  onNavigate: (tab: NavTab) => void;
  onLogout: () => Promise<void>;
}

export function Header({
  user,
  dashboard,
  mobileMenuOpen = false,
  onOpenMobileMenu,
  onNavigate,
  onLogout,
}: HeaderProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<SearchResults>(`/dashboard/search?q=${encodeURIComponent(trimmed)}`);
        setSearchResults(res);
        setSearchOpen(true);
      } catch {
        setSearchResults(null);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const formattedDate = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const firstName = user.name.split(' ')[0];
  const notifications: { id: string; title: string; subtitle: string; tab: NavTab; urgent?: boolean }[] = [];

  if (dashboard) {
    for (const a of dashboard.upcomingDeadlines.filter((d) => d.is_overdue || d.days_remaining <= 1)) {
      notifications.push({
        id: `assign-${a.id}`,
        title: a.title,
        subtitle: `${a.subject} • ${a.deadline_label}`,
        tab: 'assignments',
        urgent: a.is_overdue || a.days_remaining === 0,
      });
    }
    for (const n of dashboard.recentNotices.filter((item) => !item.is_read)) {
      notifications.push({
        id: `notice-${n.id}`,
        title: n.title,
        subtitle: `${n.category} Notice • ${n.posted_date}`,
        tab: 'notices',
        urgent: n.is_important,
      });
    }
    const nextClass = dashboard.todayTimetable.find((c) => c.time_state === 'upcoming');
    if (nextClass) {
      notifications.push({
        id: `class-${nextClass.id}`,
        title: `Upcoming Class: ${nextClass.subject}`,
        subtitle: `${nextClass.start_time}–${nextClass.end_time} • ${nextClass.classroom || 'Campus'}`,
        tab: 'timetable',
      });
    }
  }

  const hasSearchHits =
    searchResults &&
    (searchResults.assignments.length > 0 ||
      searchResults.notices.length > 0 ||
      searchResults.timetable.length > 0 ||
      searchResults.events.length > 0);

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#060913]/80 px-4 py-3.5 backdrop-blur-xl sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* Left: Mobile Menu + Greeting */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <div>
            <h1 className="font-display text-base font-semibold text-white sm:text-lg">
              Welcome back, <span className="bg-gradient-to-r from-violet-400 to-cyan-400 bg-clip-text text-transparent">{firstName}</span>
            </h1>
            <p className="text-xs text-slate-400">
              {formattedDate} • {user.major} ({user.semester})
            </p>
          </div>
        </div>

        {/* Right: Search, Quick AI, Notifications, Profile */}
        <div className="flex flex-1 items-center justify-end gap-2.5 sm:gap-3">
          {/* Global Search */}
          <div ref={searchRef} className="relative hidden w-full max-w-xs md:block">
            <label htmlFor="header-global-search" className="sr-only">
              Search assignments, notices, classes, or calendar events
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="header-global-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => searchQuery.trim() && setSearchOpen(true)}
              aria-expanded={searchOpen}
              placeholder="Search assignments, notices, classes..."
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-400 transition focus:border-violet-500/60 focus:bg-white/[0.07] focus:outline-none"
            />
            {searchOpen && searchResults && (
              <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-white/15 bg-[#0b1021]/95 p-3 shadow-2xl backdrop-blur-xl">
                {!hasSearchHits ? (
                  <p className="py-3 text-center text-xs text-slate-400">No matching campus records found.</p>
                ) : (
                  <div className="max-h-72 space-y-3 overflow-y-auto text-xs">
                    {searchResults.assignments.length > 0 && (
                      <div>
                        <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-violet-400">
                          Assignments
                        </div>
                        {searchResults.assignments.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              onNavigate('assignments');
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-slate-200 hover:bg-white/10"
                          >
                            <span className="truncate font-medium">{a.title}</span>
                            <span className="ml-2 shrink-0 text-slate-400">{a.due_date}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.notices.length > 0 && (
                      <div>
                        <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
                          Notices
                        </div>
                        {searchResults.notices.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              onNavigate('notices');
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-slate-200 hover:bg-white/10"
                          >
                            <span className="truncate font-medium">{n.title}</span>
                            <span className="ml-2 shrink-0 text-slate-400">{n.category}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.timetable.length > 0 && (
                      <div>
                        <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                          Timetable
                        </div>
                        {searchResults.timetable.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              onNavigate('timetable');
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-slate-200 hover:bg-white/10"
                          >
                            <span className="truncate font-medium">{t.subject}</span>
                            <span className="ml-2 shrink-0 text-slate-400">
                              {t.day_of_week.slice(0, 3)} {t.start_time}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.events.length > 0 && (
                      <div>
                        <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                          Calendar Events
                        </div>
                        {searchResults.events.map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              onNavigate('calendar');
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-slate-200 hover:bg-white/10"
                          >
                            <span className="truncate font-medium">{ev.title}</span>
                            <span className="ml-2 shrink-0 text-slate-400">{ev.event_date}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Ask AI Shortcut */}
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="hidden items-center gap-1.5 rounded-xl border border-violet-500/35 bg-gradient-to-r from-violet-600/20 to-cyan-500/15 px-3 py-2 text-xs font-semibold text-violet-200 transition hover:border-violet-400/60 hover:text-white sm:inline-flex"
          >
            <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
            Ask AI Agent
          </button>

          {/* Notification Center */}
          <div ref={notifRef} className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-expanded={notifOpen}
              aria-haspopup="true"
              className="relative rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
              aria-label={`Notifications (${notifications.length} active)`}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {notifications.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-violet-600 text-[10px] font-bold text-white">
                  {notifications.length}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-white/15 bg-[#0b1021]/95 p-3 shadow-2xl backdrop-blur-xl">
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-white">Campus Notifications</span>
                  <span className="text-[11px] text-slate-400">{notifications.length} active</span>
                </div>
                {notifications.length === 0 ? (
                  <p className="py-5 text-center text-xs text-slate-400">
                    All caught up! No urgent alerts.
                  </p>
                ) : (
                  <div className="max-h-72 space-y-1.5 overflow-y-auto">
                    {notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          onNavigate(n.tab);
                        }}
                        className="flex w-full items-start gap-2.5 rounded-xl border border-white/5 bg-white/[0.03] p-2.5 text-left transition hover:border-violet-500/30 hover:bg-white/[0.06]"
                      >
                        {n.urgent ? (
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                        ) : n.tab === 'timetable' ? (
                          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                        ) : (
                          <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-slate-100">{n.title}</p>
                          <p className="mt-0.5 truncate text-[11px] text-slate-400">{n.subtitle}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Profile Dropdown */}
          <div ref={profileRef} className="relative">
            <button
              type="button"
              onClick={() => setProfileOpen((prev) => !prev)}
              aria-expanded={profileOpen}
              aria-haspopup="menu"
              aria-label="Student profile menu"
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] py-1.5 pl-2 pr-2.5 text-left transition hover:bg-white/10"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-cyan-500 text-xs font-bold text-white">
                {user.name
                  .split(' ')
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase()}
              </div>
              <span className="hidden text-xs font-medium text-slate-200 sm:inline">{firstName}</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-white/15 bg-[#0b1021]/95 p-2 shadow-2xl backdrop-blur-xl">
                <div className="border-b border-white/10 px-3 py-2.5">
                  <p className="text-sm font-semibold text-white">{user.name}</p>
                  <p className="truncate text-xs text-slate-400">{user.email}</p>
                  <p className="mt-1 text-[11px] text-violet-300">{user.university}</p>
                </div>
                <div className="mt-1.5 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate('assistant');
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
                  >
                    <Bot className="h-3.5 w-3.5 text-violet-400" />
                    CampusPilot AI Agent
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate('settings');
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
                  >
                    <Settings className="h-3.5 w-3.5 text-cyan-400" />
                    Profile & Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onLogout();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/15"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { ToastContainer, type ToastItem } from './components/ui/Toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { apiRequest } from './lib/api';
import { AuthPage } from './pages/AuthPage';
import type { AiEngineMode, DashboardData, NavTab } from './types';

const OverviewPage = lazy(() =>
  import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage }))
);
const AiAssistantPage = lazy(() =>
  import('./pages/AiAssistantPage').then((m) => ({ default: m.AiAssistantPage }))
);
const AssignmentsPage = lazy(() =>
  import('./pages/AssignmentsPage').then((m) => ({ default: m.AssignmentsPage }))
);
const StudyPlannerPage = lazy(() =>
  import('./pages/StudyPlannerPage').then((m) => ({ default: m.StudyPlannerPage }))
);
const TimetablePage = lazy(() =>
  import('./pages/TimetablePage').then((m) => ({ default: m.TimetablePage }))
);
const AttendancePage = lazy(() =>
  import('./pages/AttendancePage').then((m) => ({ default: m.AttendancePage }))
);
const NoticesPage = lazy(() =>
  import('./pages/NoticesPage').then((m) => ({ default: m.NoticesPage }))
);
const CalendarPage = lazy(() =>
  import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage }))
);
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function WorkspaceFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      <span className="sr-only">Loading section content...</span>
      {Array.from({ length: 4 }).map((_, idx) => (
        <div key={idx} className="glass-surface h-32 animate-pulse rounded-2xl" />
      ))}
    </div>
  );
}

function WorkspaceApp() {
  const { user, loading: authLoading, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [dashLoading, setDashLoading] = useState(false);
  const [engineMode, setEngineMode] = useState<AiEngineMode>('unconfigured');
  const [geminiModel, setGeminiModel] = useState<string>('gemini-3.5-flash-lite');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const hasDashboardRef = useRef(false);
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    hasDashboardRef.current = Boolean(dashboard);
  }, [dashboard]);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (type: 'success' | 'error', message: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, type, message }]);
      const timer = setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  const refreshDashboard = useCallback(async () => {
    if (!user) return;
    try {
      setDashLoading((prev) => (hasDashboardRef.current ? prev : true));
      const data = await apiRequest<DashboardData>('/dashboard');
      setDashboard(data);
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setDashLoading(false);
    }
  }, [user, notify]);

  useEffect(() => {
    if (!user) {
      setDashboard(null);
      return;
    }
    refreshDashboard();
    apiRequest<{ engineMode: AiEngineMode; geminiModel?: string }>('/ai/status')
      .then((res) => {
        setEngineMode(res.engineMode);
        if (res.geminiModel) setGeminiModel(res.geminiModel);
      })
      .catch(() => {});
  }, [user, refreshDashboard]);

  if (authLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="flex min-h-screen items-center justify-center"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-violet-500 border-t-transparent" />
          <p className="text-xs font-medium text-slate-300">Initializing CampusPilot AI...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  return (
    <div className="flex min-h-screen bg-[#050811] text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:border focus:border-cyan-400 focus:bg-[#0b1021] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        engineMode={engineMode}
        geminiModel={geminiModel}
        pendingCount={dashboard?.stats.pendingAssignmentsCount || 0}
        unreadNoticesCount={dashboard?.stats.unreadNoticesCount || 0}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          user={user}
          dashboard={dashboard}
          mobileMenuOpen={mobileMenuOpen}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNavigate={setActiveTab}
          onLogout={logout}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 overflow-x-hidden px-4 py-6 outline-none sm:px-6"
        >
          <Suspense fallback={<WorkspaceFallback />}>
            {activeTab === 'overview' && (
              <OverviewPage
                dashboard={dashboard}
                loading={dashLoading}
                onNavigate={setActiveTab}
                onRefresh={refreshDashboard}
                onNotify={notify}
              />
            )}
            {activeTab === 'assistant' && (
              <AiAssistantPage
                engineMode={engineMode}
                geminiModel={geminiModel}
                onDataMutated={refreshDashboard}
                onNotify={notify}
                onEngineModeDetected={setEngineMode}
              />
            )}
            {activeTab === 'assignments' && (
              <AssignmentsPage onRefreshDashboard={refreshDashboard} onNotify={notify} />
            )}
            {activeTab === 'study-planner' && (
              <StudyPlannerPage onRefreshDashboard={refreshDashboard} onNotify={notify} />
            )}
            {activeTab === 'timetable' && (
              <TimetablePage onRefreshDashboard={refreshDashboard} onNotify={notify} />
            )}
            {activeTab === 'attendance' && (
              <AttendancePage onRefreshDashboard={refreshDashboard} onNotify={notify} />
            )}
            {activeTab === 'notices' && (
              <NoticesPage onRefreshDashboard={refreshDashboard} onNotify={notify} />
            )}
            {activeTab === 'calendar' && (
              <CalendarPage onRefreshDashboard={refreshDashboard} onNotify={notify} />
            )}
            {activeTab === 'analytics' && <AnalyticsPage dashboard={dashboard} />}
            {activeTab === 'settings' && (
              <SettingsPage
                engineMode={engineMode}
                geminiModel={geminiModel}
                onRefreshDashboard={refreshDashboard}
                onNotify={notify}
              />
            )}
          </Suspense>
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceApp />
    </AuthProvider>
  );
}

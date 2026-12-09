import { useCallback, useEffect, useState } from 'react';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { ToastContainer, type ToastItem } from './components/ui/Toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { apiRequest } from './lib/api';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AssignmentsPage } from './pages/AssignmentsPage';
import { AttendancePage } from './pages/AttendancePage';
import { AuthPage } from './pages/AuthPage';
import { CalendarPage } from './pages/CalendarPage';
import { NoticesPage } from './pages/NoticesPage';
import { OverviewPage } from './pages/OverviewPage';
import { SettingsPage } from './pages/SettingsPage';
import { StudyPlannerPage } from './pages/StudyPlannerPage';
import { TimetablePage } from './pages/TimetablePage';
import type { AiEngineMode, DashboardData, NavTab } from './types';

function WorkspaceApp() {
  const { user, loading: authLoading, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [dashLoading, setDashLoading] = useState(false);
  const [engineMode, setEngineMode] = useState<AiEngineMode>('unconfigured');
  const [geminiModel, setGeminiModel] = useState<string>('gemini-2.5-flash');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const refreshDashboard = useCallback(async () => {
    if (!user) return;
    try {
      setDashLoading((prev) => (dashboard ? prev : true));
      const data = await apiRequest<DashboardData>('/dashboard');
      setDashboard(data);
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setDashLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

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
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-violet-500 border-t-transparent" />
          <p className="text-xs font-medium text-slate-400">Initializing CampusPilot AI...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  return (
    <div className="flex min-h-screen bg-[#050811] text-slate-100">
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
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNavigate={setActiveTab}
          onLogout={logout}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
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
        </main>
      </div>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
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

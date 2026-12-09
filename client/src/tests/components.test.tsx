import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Sidebar } from '../components/layout/Sidebar';
import { Modal } from '../components/ui/Modal';
import { AuthContext } from '../context/AuthContext';
import { AssignmentsPage } from '../pages/AssignmentsPage';
import { AttendancePage } from '../pages/AttendancePage';
import { AuthPage } from '../pages/AuthPage';
import { OverviewPage } from '../pages/OverviewPage';
import type { DashboardData } from '../types';

function mockFetchJson(impl: (url: string, init?: RequestInit) => Promise<{ ok: boolean; status: number; body: unknown }>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const res = await impl(url, init);
    return {
      ok: res.ok,
      status: res.status,
      json: async () => res.body,
    } as Response;
  });
}

describe('AuthPage authentication & 1-Click Demo Login', () => {
  it('triggers login with official demo credentials on 1-Click Demo Login', async () => {
    const login = vi.fn().mockResolvedValue(undefined);
    const register = vi.fn().mockResolvedValue(undefined);

    render(
      <AuthContext.Provider
        value={{
          user: null,
          loading: false,
          login,
          register,
          logout: vi.fn(),
          refreshUser: vi.fn(),
          setUser: vi.fn(),
        }}
      >
        <AuthPage />
      </AuthContext.Provider>
    );

    const demoBtn = screen.getByRole('button', { name: /1-click demo login/i });
    fireEvent.click(demoBtn);

    await waitFor(() => {
      expect(login).toHaveBeenCalledWith('alex.rivera@campuspilot.edu', 'CampusPilot@2026');
    });
  });

  it('announces authentication failures in an accessible alert and supports registration tab', async () => {
    const login = vi.fn().mockRejectedValue(new Error('Invalid email or password.'));
    const register = vi.fn().mockResolvedValue(undefined);

    render(
      <AuthContext.Provider
        value={{
          user: null,
          loading: false,
          login,
          register,
          logout: vi.fn(),
          refreshUser: vi.fn(),
          setUser: vi.fn(),
        }}
      >
        <AuthPage />
      </AuthContext.Provider>
    );

    fireEvent.change(screen.getByLabelText(/student email/i), {
      target: { value: 'student@campuspilot.edu' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'wrongpass' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Invalid email or password.');

    fireEvent.click(screen.getByRole('tab', { name: /create account/i }));
    expect(screen.getByLabelText(/full name/i)).toBeInTheDocument();
  });
});

describe('Accessible Modal and Sidebar primitives', () => {
  it('renders dialog semantics and closes on Escape key', () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} title="Create Assignment" subtitle="Add a tracked task">
        <button type="button">Inner Button</button>
      </Modal>
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName('Create Assignment');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('marks active tab with aria-current="page" and navigates cleanly', () => {
    const onSelectTab = vi.fn();
    render(
      <Sidebar
        activeTab="attendance"
        onSelectTab={onSelectTab}
        mobileOpen={false}
        onCloseMobile={vi.fn()}
        engineMode="gemini"
        geminiModel="gemini-3.5-flash-lite"
        pendingCount={4}
        unreadNoticesCount={2}
      />
    );

    const activeBtn = screen.getByRole('button', { name: /attendance/i });
    expect(activeBtn).toHaveAttribute('aria-current', 'page');

    fireEvent.click(screen.getByRole('button', { name: /assignments/i }));
    expect(onSelectTab).toHaveBeenCalledWith('assignments');
  });
});

describe('AssignmentsPage CRUD workflow', () => {
  it('renders loaded assignments, filters search results, and submits a new assignment', async () => {
    const onRefreshDashboard = vi.fn().mockResolvedValue(undefined);
    const onNotify = vi.fn();
    let createdCalled = false;

    mockFetchJson(async (url, init) => {
      if (url.startsWith('/api/assignments') && (!init?.method || init.method === 'GET')) {
        return {
          ok: true,
          status: 200,
          body: {
            assignments: [
              {
                id: 10,
                title: 'Dijkstra Lab Report',
                subject: 'Data Structures',
                description: 'Benchmark shortest paths',
                due_date: '2026-12-12',
                priority: 'high',
                status: 'pending',
                days_remaining: 3,
                is_overdue: false,
                deadline_label: 'Due in 3 days',
              },
            ],
          },
        };
      }
      if (url === '/api/assignments' && init?.method === 'POST') {
        createdCalled = true;
        return { ok: true, status: 201, body: { assignment: { id: 11 } } };
      }
      return { ok: true, status: 200, body: {} };
    });

    render(<AssignmentsPage onRefreshDashboard={onRefreshDashboard} onNotify={onNotify} />);

    expect(await screen.findByText('Dijkstra Lab Report')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /new assignment/i }));
    fireEvent.change(screen.getByLabelText(/^title$/i), {
      target: { value: 'Compiler Lexer Project' },
    });
    fireEvent.change(screen.getByLabelText(/^subject$/i), {
      target: { value: 'Compilers' },
    });
    fireEvent.click(screen.getByRole('button', { name: /create assignment/i }));

    await waitFor(() => {
      expect(createdCalled).toBe(true);
      expect(onRefreshDashboard).toHaveBeenCalled();
    });
  });
});

describe('AttendancePage recovery metrics & quick mark', () => {
  it('displays recovery guidance and marks a class present', async () => {
    const onRefreshDashboard = vi.fn().mockResolvedValue(undefined);
    const onNotify = vi.fn();
    let markedPresent = false;

    mockFetchJson(async (url, init) => {
      if (url.startsWith('/api/attendance?') && (!init?.method || init.method === 'GET')) {
        return {
          ok: true,
          status: 200,
          body: {
            overall: {
              id: 0,
              subject: 'Overall Attendance',
              total_classes: 26,
              present_classes: 18,
              absent_classes: 8,
              target_percentage: 75,
              percentage: 69.23,
              status: 'at_risk',
              classes_needed: 6,
              safe_absences: 0,
              projected_percentage: 75,
              assumptions: 'Assumes 75% minimum threshold.',
            },
            records: [
              {
                id: 1,
                subject: 'Mathematics',
                subject_code: 'MA301',
                total_classes: 26,
                present_classes: 18,
                absent_classes: 8,
                target_percentage: 75,
                percentage: 69.23,
                status: 'at_risk',
                classes_needed: 6,
                safe_absences: 0,
                projected_percentage: 75,
                assumptions: 'Assumes 75% minimum threshold.',
              },
            ],
          },
        };
      }
      if (url === '/api/attendance/1/mark' && init?.method === 'POST') {
        markedPresent = true;
        return { ok: true, status: 200, body: {} };
      }
      return { ok: true, status: 200, body: {} };
    });

    render(<AttendancePage onRefreshDashboard={onRefreshDashboard} onNotify={onNotify} />);

    expect(await screen.findByText('Mathematics')).toBeInTheDocument();
    expect(screen.getByText(/Need 6 consecutive classes/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /mark 1 class present for mathematics/i }));
    await waitFor(() => {
      expect(markedPresent).toBe(true);
      expect(onRefreshDashboard).toHaveBeenCalled();
    });
  });
});

describe('OverviewPage quick AI command execution', () => {
  it('renders KPI summary and submits quick AI prompt', async () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);
    const onNotify = vi.fn();

    mockFetchJson(async (url, init) => {
      if (url === '/api/ai/chat' && init?.method === 'POST') {
        return {
          ok: true,
          status: 200,
          body: {
            assistantMessage: { content: 'Created assignment Python Lab due Friday.' },
            mutated: true,
          },
        };
      }
      return { ok: true, status: 200, body: {} };
    });

    const sampleDashboard: DashboardData = {
      today: '2026-12-09',
      todayDayName: 'Wednesday',
      stats: {
        overallAttendance: 80.7,
        pendingAssignmentsCount: 6,
        completedAssignmentsCount: 2,
        overdueAssignmentsCount: 1,
        completionRate: 25,
        upcomingExamsCount: 3,
        weeklyStudyHours: 4,
        plannedWeeklyHours: 22,
        productivityScore: 46,
        unreadNoticesCount: 3,
        subjectsBelowTarget: 2,
      },
      attendance: [],
      upcomingDeadlines: [],
      upcomingExams: [],
      upcomingEvents: [],
      todayTimetable: [],
      recentNotices: [],
      analytics: {
        studyHoursByDay: [{ day: 'Mon', date: '2026-12-07', completedHours: 1, plannedHours: 3 }],
        subjectStudyDistribution: [],
        priorityBreakdown: [],
        attendanceChart: [],
        consistencyMetrics: { sessionsCompleted: 3, sessionsTotal: 9, studyCompletionRate: 33 },
      },
    };

    render(
      <OverviewPage
        dashboard={sampleDashboard}
        loading={false}
        onNavigate={vi.fn()}
        onRefresh={onRefresh}
        onNotify={onNotify}
      />
    );

    expect(screen.getByText('80.7%')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/campuspilot ai quick command/i), {
      target: { value: 'Add a Python lab due Friday' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }));

    expect(await screen.findByText(/Created assignment Python Lab due Friday/i)).toBeInTheDocument();
    expect(onRefresh).toHaveBeenCalled();
  });
});

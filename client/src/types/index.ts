export type NavTab =
  | 'overview'
  | 'assistant'
  | 'assignments'
  | 'study-planner'
  | 'timetable'
  | 'attendance'
  | 'notices'
  | 'calendar'
  | 'analytics'
  | 'settings';

export interface User {
  id: number;
  name: string;
  email: string;
  university: string;
  major: string;
  semester: string;
  target_attendance: number;
  daily_study_goal: number;
  created_at?: string;
}

export interface Assignment {
  id: number;
  user_id: number;
  title: string;
  subject: string;
  description: string;
  due_date: string;
  priority: 'low' | 'medium' | 'high';
  status: 'pending' | 'completed';
  completed_at: string | null;
  days_remaining: number;
  is_overdue: boolean;
  deadline_label: string;
}

export interface AttendanceRecord {
  id: number;
  subject: string;
  subject_code: string;
  total_classes: number;
  present_classes: number;
  absent_classes: number;
  target_percentage: number;
  percentage: number;
  status: 'on_track' | 'at_risk' | 'critical' | 'no_data';
  classes_needed: number;
  safe_absences: number;
  projected_percentage: number;
  assumptions: string;
}

export interface TimetableEntry {
  id: number;
  day_of_week: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
  subject: string;
  start_time: string;
  end_time: string;
  classroom: string;
  faculty_name: string;
  time_state?: 'current' | 'upcoming' | 'completed';
  minutes_until_start?: number;
}

export interface StudySession {
  id: number;
  plan_id: number;
  day_label: string;
  session_date: string;
  subject: string;
  topic: string;
  start_time: string;
  duration_minutes: number;
  session_type: 'study' | 'revision' | 'break';
  priority: 'low' | 'medium' | 'high';
  completed: number;
}

export interface StudyPlan {
  id: number;
  title: string;
  focus_subject: string;
  daily_hours: number;
  exam_date: string;
  subjects: string[];
  summary: string;
  ai_generated: number;
  created_at: string;
  sessions: StudySession[];
  engine_mode?: 'gemini' | 'rule-based';
}

export interface NoticeAnalysis {
  summary: string;
  deadlines: string[];
  important_instructions: string[];
  actionable_tasks: {
    title: string;
    due_date: string | null;
    priority: 'low' | 'medium' | 'high';
  }[];
  grounded_note?: string;
  engine_mode?: string;
}

export interface Notice {
  id: number;
  title: string;
  content: string;
  category: 'Academic' | 'Exam' | 'Event' | 'Placement' | 'General';
  is_important: boolean;
  is_read: boolean;
  posted_date: string;
  ai_summary: NoticeAnalysis | null;
}

export interface CalendarEvent {
  id: number | string;
  source_id?: number;
  source_type?: 'calendar_event' | 'assignment';
  title: string;
  category: 'exam' | 'study_session' | 'college_event' | 'reminder' | 'assignment';
  event_date: string;
  start_time: string;
  end_time: string;
  description: string;
  location: string;
  status?: string;
}

export interface ToolCallLog {
  tool: string;
  args: Record<string, unknown>;
  status: 'executed' | 'confirmation_required' | 'error';
  result: Record<string, unknown>;
}

export interface PendingAction {
  tool: string;
  args: Record<string, unknown>;
  summary: string;
  target?: Assignment;
}

export type AiEngineMode = 'gemini' | 'demo' | 'unconfigured';

export interface ChatMessage {
  id: number;
  conversation_id: number;
  role: 'user' | 'assistant';
  content: string;
  tool_calls: ToolCallLog[];
  pending_action: PendingAction | null;
  engine_mode: AiEngineMode;
  created_at: string;
}

export interface Conversation {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface DashboardData {
  today: string;
  todayDayName: string;
  stats: {
    overallAttendance: number;
    pendingAssignmentsCount: number;
    completedAssignmentsCount: number;
    overdueAssignmentsCount: number;
    completionRate: number;
    upcomingExamsCount: number;
    weeklyStudyHours: number;
    plannedWeeklyHours: number;
    productivityScore: number;
    unreadNoticesCount: number;
    subjectsBelowTarget: number;
  };
  attendance: AttendanceRecord[];
  upcomingDeadlines: Assignment[];
  upcomingExams: CalendarEvent[];
  upcomingEvents: CalendarEvent[];
  todayTimetable: TimetableEntry[];
  recentNotices: Notice[];
  analytics: {
    studyHoursByDay: { day: string; date: string; completedHours: number; plannedHours: number }[];
    subjectStudyDistribution: { subject: string; plannedHours: number; completedHours: number }[];
    priorityBreakdown: { priority: string; pending: number; completed: number }[];
    attendanceChart: {
      subject: string;
      fullName: string;
      percentage: number;
      target: number;
      present: number;
      total: number;
    }[];
    consistencyMetrics: {
      sessionsCompleted: number;
      sessionsTotal: number;
      studyCompletionRate: number;
    };
  };
}

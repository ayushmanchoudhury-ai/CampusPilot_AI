import { CheckCircle2, Cpu, ShieldCheck, Wrench } from 'lucide-react';
import { AgentChatPanel } from '../components/ai/AgentChatPanel';
import { GlassCard } from '../components/ui/GlassCard';
import type { AiEngineMode } from '../types';

const REGISTERED_TOOLS = [
  { name: 'create_assignment', desc: 'Adds validated assignments to database' },
  { name: 'update_assignment', desc: 'Updates status, due date, or priority' },
  { name: 'delete_assignment', desc: 'Prompts confirmation before deletion' },
  { name: 'list_assignments', desc: 'Filters by due date, status, or subject' },
  { name: 'calculate_attendance', desc: 'Exact 75% recovery & buffer math' },
  { name: 'create_study_plan', desc: 'Persists weekly study & revision blocks' },
  { name: 'add_calendar_event', desc: 'Schedules study sessions & exams' },
  { name: 'get_timetable', desc: 'Queries Mon–Sat class schedule' },
  { name: 'summarize_notices', desc: 'Extracts facts strictly from notices' },
  { name: 'get_academic_summary', desc: 'Live snapshot of all student KPIs' },
];

interface AiAssistantPageProps {
  engineMode: AiEngineMode;
  geminiModel?: string;
  onDataMutated: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
  onEngineModeDetected: (mode: AiEngineMode) => void;
}

export function AiAssistantPage({
  engineMode,
  geminiModel = 'gemini-3.5-flash-lite',
  onDataMutated,
  onNotify,
  onEngineModeDetected,
}: AiAssistantPageProps) {
  return (
    <div className="grid min-w-0 gap-6 xl:grid-cols-12">
      <div className="min-w-0 xl:col-span-8">
        <AgentChatPanel
          onDataMutated={onDataMutated}
          onNotify={onNotify}
          onEngineModeDetected={onEngineModeDetected}
        />
      </div>

      <div className="min-w-0 space-y-4 xl:col-span-4">
        <GlassCard>
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Cpu className="h-4 w-4 text-cyan-400" />
            Active Execution Mode
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            {engineMode === 'gemini'
              ? `Connected to live Google Gemini API (${geminiModel}) with server-side function calling. Failures report explicitly without silent demo fallback.`
              : engineMode === 'demo'
                ? 'Running in Deterministic Demo AI Mode (ALLOW_DEMO_FALLBACK=true).'
                : `GEMINI_API_KEY is not configured in the root .env file. Add your key to enable live Google Gemini (${geminiModel}) function calling.`}
          </p>
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-300">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            Destructive actions always require explicit user confirmation.
          </div>
        </GlassCard>

        <GlassCard>
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
            <Wrench className="h-4 w-4 text-violet-400" />
            10 Autonomous Agent Tools
          </div>
          <div className="space-y-2">
            {REGISTERED_TOOLS.map((t) => (
              <div
                key={t.name}
                className="flex items-start gap-2.5 rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                <div>
                  <div className="font-mono text-[11px] font-semibold text-violet-300">{t.name}</div>
                  <div className="text-[11px] text-slate-400">{t.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}

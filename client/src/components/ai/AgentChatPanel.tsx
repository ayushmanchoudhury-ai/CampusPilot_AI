import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  User as UserIcon,
  Wrench,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { AiEngineMode, ChatMessage, Conversation, ToolCallLog } from '../../types';
import { Badge } from '../ui/Badge';
import { ConfirmModal } from '../ui/Modal';

const SUGGESTED_PROMPTS = [
  'Plan my study schedule for this week.',
  'Show all assignments due tomorrow.',
  'Add a Python assignment due Friday.',
  'How many classes do I need to attend to reach 75% attendance?',
  'Summarize my upcoming exams.',
  'Create a revision plan for mathematics.',
  'Show my pending tasks.',
  'Add a study session for tomorrow at 6 PM.',
];

function renderFormattedText(text: string) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;

        // Render inline **bold** and *italic* safely
        const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <strong key={pIdx} className="font-semibold text-white">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith('*') && part.endsWith('*')) {
            return (
              <em key={pIdx} className="text-slate-300">
                {part.slice(1, -1)}
              </em>
            );
          }
          return <React.Fragment key={pIdx}>{part}</React.Fragment>;
        });

        if (trimmed.startsWith('- ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
              <span className="flex-1">{parts}</span>
            </div>
          );
        }

        return <p key={idx}>{parts}</p>;
      })}
    </div>
  );
}

function ToolCallChip({ log }: { log: ToolCallLog }) {
  const [expanded, setExpanded] = useState(false);

  const statusColor =
    log.status === 'executed'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
      : log.status === 'confirmation_required'
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
        : 'border-rose-500/30 bg-rose-500/10 text-rose-300';

  return (
    <div className={`rounded-xl border px-3 py-2 text-xs ${statusColor}`}>
      <button
        type="button"
        onClick={() => setExpanded((p) => !p)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-2 font-mono font-medium">
          <Wrench className="h-3.5 w-3.5 shrink-0" />
          <span>{log.tool}()</span>
          <span className="rounded bg-black/25 px-1.5 py-0.5 text-[10px] uppercase tracking-wider">
            {log.status.replace('_', ' ')}
          </span>
        </span>
        {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </button>
      {expanded && (
        <div className="mt-2 space-y-1.5 border-t border-white/10 pt-2 font-mono text-[11px] text-slate-300">
          <div>
            <span className="text-slate-400">Args:</span> {JSON.stringify(log.args)}
          </div>
          <div className="max-h-36 overflow-auto rounded bg-black/30 p-2 text-[10px] text-slate-300">
            {JSON.stringify(log.result, null, 2)}
          </div>
        </div>
      )}
    </div>
  );
}

interface AgentChatPanelProps {
  onDataMutated: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error', message: string) => void;
  onEngineModeDetected?: (mode: AiEngineMode) => void;
  compact?: boolean;
}

export function AgentChatPanel({
  onDataMutated,
  onNotify,
  onEngineModeDetected,
  compact = false,
}: AgentChatPanelProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [engineMode, setEngineMode] = useState<AiEngineMode>('unconfigured');
  const [geminiModel, setGeminiModel] = useState<string>('gemini-3.5-flash-lite');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [apiError, setApiError] = useState<{ message: string; retryPrompt?: string } | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(
    async (convId?: number) => {
      try {
        setLoadingHistory(true);
        const query = convId ? `?conversationId=${convId}` : '';
        const data = await apiRequest<{
          conversations: Conversation[];
          activeConversationId: number;
          messages: ChatMessage[];
          engineMode: AiEngineMode;
          geminiModel?: string;
        }>(`/ai/conversations${query}`);
        setConversations(data.conversations);
        setActiveConvId(data.activeConversationId);
        setMessages(data.messages);
        setEngineMode(data.engineMode);
        if (data.geminiModel) setGeminiModel(data.geminiModel);
        onEngineModeDetected?.(data.engineMode);
      } catch (err) {
        onNotify('error', (err as Error).message);
      } finally {
        setLoadingHistory(false);
      }
    },
    [onEngineModeDetected, onNotify]
  );

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;

    setApiError(null);
    const tempId = Date.now();
    const optimisticUser: ChatMessage = {
      id: tempId,
      conversation_id: activeConvId || 0,
      role: 'user',
      content: text,
      tool_calls: [],
      pending_action: null,
      engine_mode: engineMode,
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUser]);
    if (!textOverride) setInput('');
    setSending(true);

    try {
      const res = await apiRequest<{
        conversationId: number;
        assistantMessage: ChatMessage;
        engineMode: AiEngineMode;
        mutated: boolean;
      }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeConvId || undefined,
          message: text,
        }),
      });

      setActiveConvId(res.conversationId);
      setEngineMode(res.engineMode);
      onEngineModeDetected?.(res.engineMode);
      setMessages((prev) => [...prev, res.assistantMessage]);

      if (res.mutated) {
        await onDataMutated();
        onNotify('success', 'CampusPilot AI updated your workspace.');
      }
    } catch (err) {
      const errMsg = (err as Error).message || 'Failed to get response from CampusPilot AI.';
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setApiError({ message: errMsg, retryPrompt: text });
      onNotify('error', errMsg);
    } finally {
      setSending(false);
    }
  };

  const handleConfirmAction = async (messageId: number, approved: boolean) => {
    try {
      setSending(true);
      const res = await apiRequest<{
        mutated: boolean;
        assistantMessage: ChatMessage;
      }>('/ai/confirm-action', {
        method: 'POST',
        body: JSON.stringify({ messageId, approved }),
      });

      setMessages((prev) =>
        prev
          .map((m) => (m.id === messageId ? { ...m, pending_action: null } : m))
          .concat(res.assistantMessage)
      );

      if (res.mutated) {
        await onDataMutated();
        onNotify('success', 'Confirmed action executed.');
      }
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSending(false);
    }
  };

  const handleNewConversation = async () => {
    try {
      const data = await apiRequest<{ conversation: Conversation }>('/ai/conversations', {
        method: 'POST',
        body: JSON.stringify({ title: `Session ${conversations.length + 1}` }),
      });
      await loadConversations(data.conversation.id);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleClearChat = async () => {
    if (!activeConvId) return;
    try {
      await apiRequest(`/ai/conversations/${activeConvId}/messages`, { method: 'DELETE' });
      setMessages([]);
      setClearModalOpen(false);
      onNotify('success', 'Conversation history cleared.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  return (
    <div
      className={`flex w-full min-w-0 flex-col overflow-hidden glass-surface rounded-2xl ${compact ? 'h-[540px]' : 'h-[calc(100vh-11rem)] min-h-[580px]'}`}
    >
      {/* Agent Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-cyan-500 shadow-glow">
            <Bot className="h-5 w-5 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm font-semibold text-white">CampusPilot AI Agent</h2>
              <Badge
                variant={
                  engineMode === 'gemini' ? 'purple' : engineMode === 'demo' ? 'cyan' : 'amber'
                }
              >
                <Cpu className="h-3 w-3" />
                {engineMode === 'gemini'
                  ? `Live Gemini (${geminiModel})`
                  : engineMode === 'demo'
                    ? 'Demo AI Engine'
                    : 'Gemini Key Required'}
              </Badge>
            </div>
            <p className="text-[11px] text-slate-400">
              Autonomous tool execution • Assignments, Attendance, Planner, Calendar & Notices
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {conversations.length > 1 && (
            <select
              aria-label="Select conversation"
              value={activeConvId || ''}
              onChange={(e) => loadConversations(Number(e.target.value))}
              className="max-w-[160px] rounded-xl border border-white/10 bg-[#0b1021] px-2.5 py-1.5 text-xs text-slate-200 focus:border-violet-500 focus:outline-none"
            >
              {conversations.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={handleNewConversation}
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
          >
            <Plus className="h-3.5 w-3.5" />
            New Chat
          </button>
          <button
            type="button"
            onClick={() => setClearModalOpen(true)}
            disabled={messages.length === 0}
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 space-y-4 overflow-y-auto overflow-x-hidden p-4 sm:p-5">
        {loadingHistory ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            Loading conversation history...
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/15 border border-violet-500/30">
              <Sparkles className="h-6 w-6 text-violet-400" />
            </div>
            <h3 className="font-display text-base font-semibold text-white">
              Ready to pilot your semester
            </h3>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              Give a natural language instruction below. I execute real database actions and update your dashboard live.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            const timeLabel = new Date(
              msg.created_at.includes('T') ? msg.created_at : `${msg.created_at}Z`
            ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

            return (
              <div
                key={msg.id}
                className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : ''}`}
              >
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                    isUser
                      ? 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300'
                      : 'border-violet-500/35 bg-violet-600/20 text-violet-300'
                  }`}
                >
                  {isUser ? <UserIcon className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                </div>

                <div className={`min-w-0 max-w-[85%] space-y-2 ${isUser ? 'items-end text-right' : ''}`}>
                  <div
                    className={`break-words rounded-2xl px-4 py-3 text-left ${
                      isUser
                        ? 'bg-gradient-to-br from-violet-600/35 to-indigo-600/30 border border-violet-500/35 text-slate-100'
                        : 'bg-white/[0.04] border border-white/10 text-slate-200'
                    }`}
                  >
                    {renderFormattedText(msg.content)}
                  </div>

                  {/* Tool execution indicators */}
                  {msg.tool_calls && msg.tool_calls.length > 0 && (
                    <div className="space-y-1.5 text-left">
                      {msg.tool_calls.map((log, i) => (
                        <ToolCallChip key={`${msg.id}-tool-${i}`} log={log} />
                      ))}
                    </div>
                  )}

                  {/* Destructive Action Confirmation Card */}
                  {msg.pending_action && (
                    <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-left">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                        <div className="flex-1">
                          <p className="text-xs font-semibold text-amber-200">
                            Confirmation Required
                          </p>
                          <p className="mt-0.5 text-xs text-slate-200">
                            {msg.pending_action.summary}
                          </p>
                          <div className="mt-3 flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleConfirmAction(msg.id, true)}
                              disabled={sending}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => handleConfirmAction(msg.id, false)}
                              disabled={sending}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Cancel
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center gap-2 px-1 text-[10px] text-slate-500">
                    <span>{timeLabel}</span>
                    {!isUser && (
                      <span>• {msg.engine_mode === 'gemini' ? 'Gemini Tool Agent' : 'Demo Agent'}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}

        {/* Typing indicator */}
        {sending && (
          <div role="status" aria-live="polite" className="flex items-start gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-violet-500/35 bg-violet-600/20 text-violet-300">
              <Bot className="h-4 w-4" />
            </div>
            <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-xs text-slate-300">
              <span className="flex gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-violet-400 animate-bounce [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-bounce [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-violet-400 animate-bounce" />
              </span>
              <span>
                {engineMode === 'gemini'
                  ? `Contacting ${geminiModel} & executing tools...`
                  : 'Executing campus tools...'}
              </span>
            </div>
          </div>
        )}

        {/* API Failure Banner */}
        {apiError && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-100"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <div>
                  <p className="font-semibold text-rose-200">Gemini AI Request Failed</p>
                  <p className="mt-0.5 leading-relaxed text-rose-100/90">{apiError.message}</p>
                </div>
              </div>
              {apiError.retryPrompt && (
                <button
                  type="button"
                  onClick={() => sendMessage(apiError.retryPrompt)}
                  disabled={sending}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-rose-500/30 disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  Retry
                </button>
              )}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Suggested Prompts */}
      <div className="min-w-0 w-full overflow-hidden border-t border-white/10 bg-white/[0.02] px-4 py-2.5">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => sendMessage(prompt)}
              disabled={sending}
              className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-slate-300 transition hover:border-violet-500/40 hover:bg-violet-500/15 hover:text-white disabled:opacity-40"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="flex items-center gap-2.5 border-t border-white/10 bg-[#070b17]/80 p-3.5"
      >
        <label htmlFor="ai-chat-input" className="sr-only">
          Ask CampusPilot AI Agent
        </label>
        <input
          id="ai-chat-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Ask CampusPilot AI (e.g., "Add a Python assignment due Friday")...'
          className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder-slate-400 transition focus:border-violet-500/60 focus:bg-white/[0.07] focus:outline-none"
        />
        <button
          type="submit"
          disabled={!input.trim() || sending}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white shadow-glow transition hover:brightness-110 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>

      <ConfirmModal
        open={clearModalOpen}
        onClose={() => setClearModalOpen(false)}
        onConfirm={handleClearChat}
        title="Clear Conversation History"
        description="This will remove all messages in the current AI conversation. Your assignments, attendance, study plans, and calendar events remain untouched."
        confirmLabel="Clear Chat"
      />
    </div>
  );
}

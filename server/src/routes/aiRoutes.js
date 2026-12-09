import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { aiRateLimiter } from '../middleware/rateLimit.js';
import { executeTool, processAgentMessage, TOOL_DECLARATIONS } from '../services/aiAgentService.js';
import { getAiEngineMode, isGeminiConfigured } from '../services/geminiClient.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { safeJsonParse, validateIdParam } from '../utils/parsers.js';

const router = Router();
router.use(requireAuth);

const chatSchema = z.object({
  conversationId: z.number().int().optional(),
  message: z.string().trim().min(1, 'Message cannot be empty').max(2000),
});

const confirmSchema = z.object({
  messageId: z.number().int(),
  approved: z.boolean(),
});

router.get('/status', (_req, res) => {
  return res.json({
    geminiConfigured: isGeminiConfigured(),
    geminiModel: config.geminiModel,
    engineMode: getAiEngineMode(),
    allowDemoFallback: config.allowDemoFallback,
    tools: TOOL_DECLARATIONS.map((t) => ({ name: t.name, description: t.description })),
  });
});

router.get(
  '/conversations',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    let conversations = await db
      .prepare('SELECT * FROM conversations WHERE user_id = ? ORDER BY updated_at DESC, id DESC')
      .all(req.user.id);

    if (conversations.length === 0) {
      const created = await db
        .prepare('INSERT INTO conversations (user_id, title) VALUES (?, ?)')
        .run(req.user.id, 'CampusPilot Command Center');
      conversations = await db
        .prepare('SELECT * FROM conversations WHERE id = ?')
        .all(Number(created.lastInsertRowid));
    }

    const activeConvId = Number(req.query.conversationId || conversations[0].id);
    const ownedConv = conversations.find((c) => c.id === activeConvId) || conversations[0];

    const rawMessages = await db
      .prepare('SELECT * FROM chat_messages WHERE conversation_id = ? AND user_id = ? ORDER BY id ASC')
      .all(ownedConv.id, req.user.id);

    const messages = rawMessages.map((m) => ({
      ...m,
      tool_calls: safeJsonParse(m.tool_calls_json, []),
      pending_action: safeJsonParse(m.pending_action_json, null),
    }));

    return res.json({
      conversations,
      activeConversationId: ownedConv.id,
      messages,
      geminiConfigured: isGeminiConfigured(),
      geminiModel: config.geminiModel,
      engineMode: getAiEngineMode(),
    });
  })
);

router.post(
  '/conversations',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const title = String(req.body?.title || 'New CampusPilot Session').trim().slice(0, 100);
    const created = await db
      .prepare('INSERT INTO conversations (user_id, title) VALUES (?, ?)')
      .run(req.user.id, title || 'New CampusPilot Session');
    const conv = await db
      .prepare('SELECT * FROM conversations WHERE id = ?')
      .get(Number(created.lastInsertRowid));
    return res.status(201).json({ conversation: conv });
  })
);

router.post('/chat', aiRateLimiter, validateBody(chatSchema), async (req, res) => {
  try {
    const db = await getDb();
    let conversationId = req.validated.conversationId;

    if (conversationId) {
      const conv = await db
        .prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?')
        .get(conversationId, req.user.id);
      if (!conv) {
        return res.status(404).json({ error: 'Conversation not found.' });
      }
    } else {
      const latest = await db
        .prepare('SELECT id FROM conversations WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1')
        .get(req.user.id);
      if (latest) {
        conversationId = latest.id;
      } else {
        const created = await db
          .prepare('INSERT INTO conversations (user_id, title) VALUES (?, ?)')
          .run(req.user.id, 'CampusPilot Command Center');
        conversationId = Number(created.lastInsertRowid);
      }
    }

    const result = await processAgentMessage(db, req.user, conversationId, req.validated.message);
    return res.json({
      conversationId,
      assistantMessage: result.message,
      engineMode: result.engineMode,
      mutated: result.mutated,
    });
  } catch (err) {
    console.error('[CampusPilot AI Chat Error]', err.message);
    return res.status(err.statusCode || err.status || 500).json({
      error: err.message || 'AI Assistant failed to process message.',
      code: err.code || 'AI_CHAT_ERROR',
      engineMode: getAiEngineMode(),
    });
  }
});

router.post(
  '/confirm-action',
  validateBody(confirmSchema),
  asyncHandler(async (req, res) => {
    const { messageId, approved } = req.validated;
    const db = await getDb();
    const msg = await db
      .prepare('SELECT * FROM chat_messages WHERE id = ? AND user_id = ?')
      .get(messageId, req.user.id);

    if (!msg || !msg.pending_action_json) {
      return res.status(404).json({ error: 'Pending confirmation action not found.' });
    }

    const pending = safeJsonParse(msg.pending_action_json, null);
    if (!pending) {
      return res.status(400).json({ error: 'Malformed pending confirmation action.' });
    }

    // Clear pending_action on original message so it cannot be re-executed twice
    await db.prepare('UPDATE chat_messages SET pending_action_json = NULL WHERE id = ?').run(msg.id);

    if (!approved) {
      const cancelInsert = await db
        .prepare(
          `INSERT INTO chat_messages (conversation_id, user_id, role, content, engine_mode)
           VALUES (?, ?, 'assistant', ?, ?)`
        )
        .run(
          msg.conversation_id,
          req.user.id,
          `Action cancelled. **${pending.summary}** was not executed.`,
          msg.engine_mode || 'gemini'
        );
      const saved = await db
        .prepare('SELECT * FROM chat_messages WHERE id = ?')
        .get(Number(cancelInsert.lastInsertRowid));
      return res.json({
        mutated: false,
        assistantMessage: { ...saved, tool_calls: [], pending_action: null },
      });
    }

    const execResult = await executeTool(db, req.user.id, pending.tool, {
      ...pending.args,
      confirmed: true,
    });
    const toolLogs = [
      {
        tool: pending.tool,
        args: { ...pending.args, confirmed: true },
        status: execResult.ok ? 'executed' : 'error',
        result: execResult,
      },
    ];

    const replyText = execResult.ok
      ? `Confirmed and executed: **${pending.summary}**. Database and dashboard updated.`
      : `Could not execute action: ${execResult.error || 'Unknown error.'}`;

    const replyInsert = await db
      .prepare(
        `INSERT INTO chat_messages (conversation_id, user_id, role, content, tool_calls_json, engine_mode)
         VALUES (?, ?, 'assistant', ?, ?, ?)`
      )
      .run(
        msg.conversation_id,
        req.user.id,
        replyText,
        JSON.stringify(toolLogs),
        msg.engine_mode || 'gemini'
      );

    const saved = await db
      .prepare('SELECT * FROM chat_messages WHERE id = ?')
      .get(Number(replyInsert.lastInsertRowid));
    return res.json({
      mutated: Boolean(execResult.mutated),
      assistantMessage: {
        ...saved,
        tool_calls: toolLogs,
        pending_action: null,
      },
    });
  })
);

router.delete(
  '/conversations/:id/messages',
  validateIdParam('id', 'conversation'),
  asyncHandler(async (req, res) => {
    const convId = req.parsedIds.id;
    const db = await getDb();
    const conv = await db
      .prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?')
      .get(convId, req.user.id);
    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    await db
      .prepare('DELETE FROM chat_messages WHERE conversation_id = ? AND user_id = ?')
      .run(convId, req.user.id);
    return res.json({ cleared: true, conversationId: convId });
  })
);

export default router;

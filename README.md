# CampusPilot AI

> **Your Smart Campus. One AI Agent.**

CampusPilot AI is a full-stack autonomous academic operating system built for students. Unlike static dashboards or chat-only wrappers, **CampusPilot AI Agent** executes real database operations across assignments, 75% attendance recovery math, weekly study planning, timetable tracking, campus notice intelligence, and smart calendar events.

---

## Local Demo Credentials (Demo-Only)

> [!NOTE]
> The account below is a **fictional local/hackathon demo-only student profile** automatically seeded by `server/src/db/seed.js` for evaluation. It does not use any real personal credentials and is intended strictly for local/demo testing.

- **Email:** `alex.rivera@campuspilot.edu`
- **Password:** `CampusPilot@2026`
- **Quick Login:** Click **"1-Click Demo Login"** on the sign-in screen to enter the pre-seeded demo workspace immediately.

---

## Core Features

1. **Autonomous CampusPilot AI Agent (10 Real Tools)**
   - Natural language command center backed by **Google Gemini Function Calling** (when `GEMINI_API_KEY` is configured) and a zero-config **Deterministic Demo AI Engine** fallback.
   - Displays live tool execution badges (`executed`, `confirmation_required`, `error`), expandable arguments/results, conversation history, typing indicators, suggested prompts, and safety confirmation cards before destructive actions (such as deleting an assignment).
   - Registered tools:
     - `create_assignment`
     - `update_assignment`
     - `delete_assignment` (confirmation-gated)
     - `list_assignments`
     - `calculate_attendance`
     - `create_study_plan`
     - `add_calendar_event`
     - `get_timetable`
     - `summarize_notices`
     - `get_academic_summary`
2. **Executive Overview Dashboard**
   - Live KPIs computed from SQLite: Overall Attendance %, Pending Assignments, Upcoming Exams, Weekly Study Hours, and Composite Productivity Score.
   - Quick AI command bar, Recharts attendance & study charts, upcoming deadlines, today's live timetable, and recent notices.
3. **Smart Assignment Manager**
   - Complete CRUD, status toggle, subject/priority/due date management, deadline indicators (*Overdue by X days*, *Due today*, *Due tomorrow*), and All/Pending/Completed/Overdue filters.
4. **AI Study Planner**
   - Generates structured weekly & subject-focused study schedules (including study, revision, and recovery break blocks) using Gemini or the deterministic rule-based allocator. Supports saving, editing, deleting, adding custom sessions, and toggling session completion.
5. **Smart Attendance System**
   - Subject-wise tracker using `(Present Classes / Total Classes) × 100`, quick `+1 Present` / `+1 Absent` controls, adjustable target attendance calculator (default 75%), exact consecutive classes needed to recover, safe absence buffer, and transparent calculation assumptions.
6. **Smart Weekly Timetable**
   - Monday–Saturday schedule with live *Current Class* indicator, *Upcoming Next* countdown, classroom, faculty details, and full CRUD.
7. **Campus Notice Intelligence**
   - Category filtering, search, read/unread & important flags, plus an AI Notice Summarizer that extracts summaries, deadlines, mandatory instructions, and actionable tasks strictly from provided text without inventing missing details.
8. **Smart Calendar & Academic Analytics**
   - Interactive monthly calendar combining exams, study sessions, college events, reminders, and assignment deadlines.
   - Recharts analytics powered exclusively by persisted database records.

---

## Technology Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide React, Recharts
- **Backend:** Node.js (v22+/v26), Express.js, Zod validation, Helmet, CORS, Cookie-based & Bearer JWT Auth, `crypto.scryptSync` password hashing
- **Database:** SQLite / Turso (managed libSQL) via `@libsql/client` (schema auto-created via `server/src/db/database.js`; local SQLite file in development, Turso cloud database required in production/Vercel)
- **AI Engine:** Official Google GenAI SDK (`@google/genai`) using `gemini-3.5-flash-lite` with function calling + optional Deterministic Demo AI Engine fallback (`ALLOW_DEMO_FALLBACK`)

---

## Architecture Overview

```text
campuspilot-ai/
├── .env.example                 # Environment variable template
├── package.json                 # Root concurrent dev/build/start scripts
├── server/
│   ├── package.json
│   └── src/
│       ├── index.js             # Express app, middleware, static production serving
│       ├── config.js            # Env configuration loader
│       ├── db/
│       │   ├── database.js      # @libsql/client Turso/SQLite adapter & 10-table schema
│       │   ├── seed.js          # Hackathon demo student seeder (dev only)
│       │   ├── seedCli.js       # CLI re-seed utility
│       │   └── migrateToTurso.js # Safe local SQLite -> Turso migration script
│       ├── middleware/
│       │   ├── auth.js          # JWT verification (httpOnly cookie + Bearer)
│       │   └── validate.js      # Zod request validation
│       ├── services/
│       │   ├── academicService.js # Attendance math, dashboard KPIs, planner, notice analysis
│       │   ├── aiAgentService.js  # 10-tool AI executor, Gemini loop, Demo NLU engine
│       │   └── geminiClient.js    # Server-side @google/genai SDK client & error mapper
│       └── routes/              # Auth, Dashboard, Assignments, Attendance, Timetable, StudyPlans, Notices, Calendar, AI
└── client/
    ├── package.json
    └── src/
        ├── App.tsx              # Authenticated workspace shell & navigation
        ├── context/AuthContext.tsx
        ├── lib/api.ts
        ├── components/          # Sidebar, Header, GlassCard, Modal, Toast, AgentChatPanel
        └── pages/               # Overview, AI Assistant, Assignments, Study Planner, Timetable, Attendance, Notices, Calendar, Analytics, Settings
```

---

## Installation & Setup

### Prerequisites
- **Node.js 22.5+** (tested on Node.js v26.14.0 LTS with built-in `node:sqlite`)
- **npm**

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment Variables & Google Gemini API
Copy `.env.example` to `.env` in the project root (`.env` is gitignored and must never be committed):
```bash
cp .env.example .env
```

Edit `.env` and set your keys:
- `PORT` — Backend API port (default `5000`)
- `JWT_SECRET` — **Required.** Strong random signing secret for session JWTs (server refuses to start if missing or using the example placeholder; generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
- `CLIENT_ORIGIN` — Comma-separated allowed frontend origins for CORS (default `http://localhost:5173`; add your Vercel URL in production)
- `VITE_API_URL` — *(Vercel frontend env var)* Public base URL of your hosted Express backend (leave unset for local dev proxy / single-server production)
- `DB_PATH` — Local SQLite file path for development (default `./data/campuspilot.db`; ignored when `TURSO_DATABASE_URL` is set)
- `TURSO_DATABASE_URL` — **Required in production/Vercel.** Your Turso libSQL database URL (`libsql://...`)
- `TURSO_AUTH_TOKEN` — **Required in production/Vercel.** Your Turso database auth token
- `GEMINI_API_KEY` — Your server-side Google AI Studio Gemini API key (never exposed to the frontend)
- `GEMINI_MODEL` — Gemini model name (default `gemini-3.5-flash-lite`)
- `ALLOW_DEMO_FALLBACK` — Keep `false` for strict live Gemini responses with explicit error reporting; set `true` only if you want deterministic offline demo fallback when `GEMINI_API_KEY` is blank

### 3. Run in Development Mode
Runs both Express API (`http://localhost:5000`) and Vite React app (`http://localhost:5173`):
```bash
npm run dev
```

### 4. Production Build & Single-Server Start
```bash
npm run build
npm start
```
Then open `http://localhost:5000`.

### 5. One-Click Vercel Deployment (Single Repository, Frontend + Serverless API + Turso DB)
CampusPilot AI is configured via `vercel.json` and `/api/index.js` to deploy **both the Vite React frontend and Express `/api/*` backend in a single Vercel project** backed by persistent **Turso (managed libSQL)**:
1. Create a free database at [Turso](https://turso.tech) and copy `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. *(Optional: run `npm --prefix server run db:migrate` locally to copy any existing local SQLite rows to Turso without overwriting data.)*
2. Import this GitHub repository into **Vercel** (leave Root Directory as `.`).
3. Add the required **Environment Variables** in Vercel Project Settings:
   - `TURSO_DATABASE_URL` — Your Turso database URL (`libsql://...`)
   - `TURSO_AUTH_TOKEN` — Your Turso auth token
   - `JWT_SECRET` — Strong random secret (at least 32 characters)
   - `GEMINI_API_KEY` — Your Google AI Studio Gemini API key
   - *(Optional)* `GEMINI_MODEL=gemini-3.5-flash-lite`, `ALLOW_DEMO_FALLBACK=false`
4. Click **Deploy**.
   - Vercel automatically runs `npm install` (installing root serverless dependencies + `client/` + `server/`), `npm run build` (`client/dist`), and deploys `api/index.js` on Node.js `24.x`.
   - Schema tables initialize automatically on Turso without `/tmp` storage and without automatic demo-account reseeding in production.

---

## REST API Reference

| Area | Endpoints |
| :--- | :--- |
| **Health** | `GET /api/health` |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PUT /api/auth/profile`, `POST /api/auth/reset-demo` |
| **Dashboard & Search** | `GET /api/dashboard`, `GET /api/dashboard/search?q=` |
| **AI Agent** | `GET /api/ai/status`, `GET /api/ai/conversations`, `POST /api/ai/conversations`, `POST /api/ai/chat`, `POST /api/ai/confirm-action`, `DELETE /api/ai/conversations/:id/messages` |
| **Assignments** | `GET /api/assignments?filter=`, `POST /api/assignments`, `PUT /api/assignments/:id`, `PATCH /api/assignments/:id/toggle`, `DELETE /api/assignments/:id` |
| **Attendance** | `GET /api/attendance?target=`, `POST /api/attendance`, `PUT /api/attendance/:id`, `POST /api/attendance/:id/mark`, `DELETE /api/attendance/:id` |
| **Study Planner** | `GET /api/study-plans`, `POST /api/study-plans/generate`, `PUT /api/study-plans/:id`, `DELETE /api/study-plans/:id`, `POST /api/study-plans/:planId/sessions`, `PATCH /api/study-plans/sessions/:sessionId/toggle`, `DELETE /api/study-plans/sessions/:sessionId` |
| **Timetable** | `GET /api/timetable`, `POST /api/timetable`, `PUT /api/timetable/:id`, `DELETE /api/timetable/:id` |
| **Notices** | `GET /api/notices`, `POST /api/notices`, `PUT /api/notices/:id`, `PATCH /api/notices/:id/read`, `POST /api/notices/analyze`, `DELETE /api/notices/:id` |
| **Calendar** | `GET /api/calendar`, `POST /api/calendar`, `PUT /api/calendar/:id`, `DELETE /api/calendar/:id` |

---

## Live Hackathon Demo Workflow

1. **Login:** Open the app and click **1-Click Demo Login** (`alex.rivera@campuspilot.edu`).
2. **Overview:** Inspect live attendance %, pending assignments, upcoming exams, today's classes, and Recharts visualizations.
3. **Create Assignment via AI:** Open **AI Assistant** and send: `"Add a Python assignment due Friday."` — observe the `create_assignment()` tool execution chip and immediate update in **Assignments**.
4. **75% Attendance Recovery:** Ask: `"How many classes do I need to attend to reach 75% attendance?"` — observe exact recovery calculations for Mathematics (`18/26 = 69.2%`) and Operating Systems (`22/30 = 73.3%`).
5. **Generate Study Plan:** Ask: `"Create a revision plan for mathematics."` — open **Study Planner** to verify the saved sessions.
6. **Schedule Session:** Ask: `"Add a study session for tomorrow at 6 PM."` — verify it appears in **Calendar**.
7. **Destructive Safety Confirmation:** Ask: `"Delete the Python assignment"` — verify the confirmation card appears before deletion occurs.
8. **Notice Intelligence:** Open **Campus Notices**, click **Analyze** on the Mid-Semester Exam notice, and convert extracted tasks into assignments.
### Latest Update
Production authentication and demo login improvements.

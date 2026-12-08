# DesignFlow — Employee Task Management System

Modern, light-themed internal task management system built for a design team with **Next.js 16**, **TypeScript**, **Tailwind CSS**, and **Supabase (Postgres + Auth + RLS)**.

## Core Capabilities

- **Add New Task Form**: Date picker, Designer dropdown, Work Description, Work Priority/Category (`Major`, `Complex`, `Standard`, `Routine` in exact order), and Completion checkbox with immediate persistence.
- **Task Management Dashboard**: Filter by status (`All`, `Pending`, `Completed`), search, filter by designer/category, toggle completion inline, quick-reassign designers, edit task details, or delete tasks with visually distinct completed vs. pending states.
- **Manageable Design Team & Manager Access (`/team`)**: Add, edit, archive/restore, or delete designers, plus approve additional manager accounts.
- **Modular Create-Only Company Website Integration (`/integrations`)**:
  - Separated cleanly under `src/lib/integrations/company-site/`.
  - Exposes **only** `createTaskOnly()` — edits, completions, and deletions in DesignFlow never modify or delete tasks on the existing company website.
  - Uses per-task UUID idempotency keys + a Postgres partial unique index (`integration_logs_one_success_per_key_idx`) to prevent duplicate task creation on retries.
  - Supports **REST API / Webhook** and **Browser Automation Workflow** adapters ready to connect once the existing website's URL, auth method, and API/form workflow details are provided.

- **Review Management**: Open any task (click its description or the review icon) to record designer submissions, approve work or request revisions with feedback, and see the permanent, chronological review history. Review Count, Revision Count, first-submission approval, and bonus/deduction points are tracked per task, separately from completion status. Approved tasks are locked until a manager explicitly reopens them.
- **Monthly Designer Performance (`/performance`)**: Per-designer monthly report built from the review history (reviews, approvals, revisions, first-pass rate, bonus, deductions, net points), with drill-down and CSV export. Scoring rules are configurable at `/performance/settings`.

## Setup Instructions

1. **Create a Supabase Project** and copy `.env.example` to `.env.local`:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx
   ```
2. **Apply the Database Schema**:
   Open your Supabase Dashboard → **SQL Editor** and run [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql).
   Then run [`supabase/migrations/0002_review_management.sql`](supabase/migrations/0002_review_management.sql) to add review management and performance settings (additive; existing data is untouched).
   *(Optional)* Run [`supabase/seed.sql`](supabase/seed.sql) to preload starter designers.
3. **Run Locally**:
   ```bash
   npm install
   npm run dev
   ```
4. **Create First Manager Account**:
   Visit `http://localhost:3000/login` and sign up. The first registered account is automatically activated as the Manager.

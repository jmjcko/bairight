# Architecture

## Overview
**bAIright** (the npm package name is still `orthostride-shopper`, v1.0.40) is a Next.js 15 App Router web app. It works as an AI shopping consultant and prompt-engineering tool, and the user can pick English or Czech. It grew out of a podiatry and running-shoe recommender ("OrthoStride"). Many shoe- and biomechanics-specific modules are still in the code, next to a newer "universal agent" flow that works for any product category.

The main flow runs as follows:
1. The user types a product query.
2. The "Luke" research agent (`/api/agent/research-parameters`, which always uses a server-side Gemini key) finds the decision parameters for that domain.
3. A dynamic wizard collects the user's answers (`/api/agent/generate-wizard`, `DynamicAgentWizard`).
4. The answers are compiled into a prompt and evaluated (`/api/agent/evaluate-universal-agent`).
5. The user continues in a conversational chat (`/api/agent/chat`).

For LLM calls the app uses Google Gemini, OpenAI or Anthropic. Users can bring their own key (BYOK); the key is kept in the browser in an XOR + base64 obfuscated form (`src/lib/auth/VaultService.ts`). If no user key is given, the server falls back to keys from environment variables.

The app persists data in two layers: `localStorage` first, plus an optional sync to Supabase (Postgres with RLS) for signed-in users. Sign-in uses Google Identity Services: the Google JWT is decoded on the client, and the session is stored in `localStorage`.

## Stack
- **Framework:** Next.js ^15.2.1 (App Router), React 19, TypeScript ^5.8 (`strict`, path alias `@/* → src/*`).
- **Styling:** Tailwind CSS v4 (`@tailwindcss/postcss`), a large custom `src/app/globals.css` with "Material" design tokens, `clsx` + `tailwind-merge`, `lucide-react`, and the Google fonts Space Grotesk and Inter Tight through `next/font`.
- **Data:** Supabase (`@supabase/supabase-js` ^2.49), with SQL in `supabase/schema.sql` and `supabase/migrations/`.
- **LLM providers:** called over raw HTTP; there is no SDK dependency. Helpers live in `real-llm-service.ts`, `anthropic-helper.ts` and `model-discovery-service.ts`.
- **Analytics:** `@vercel/analytics`.
- **Testing:** Vitest ^5 with jsdom, React Testing Library and jest-dom.
- **Tooling:** Prettier (`.prettierrc.json`), a git pre-commit hook in `.githooks/`, and one-off Python maintenance scripts in `scripts/`.

## Directory / module map
| Path | Purpose |
|---|---|
| `src/app/` | App Router pages, layouts, metadata routes (`manifest.ts`, `robots.ts`, `sitemap.ts`) and `globals.css` |
| `src/app/api/agent/*` | Server route handlers for the agent: chat, research, wizard generation, evaluation, key testing, profile, markdown definition |
| `src/app/api/auth/config` | Returns the Google OAuth client ID |
| `src/app/api/cron/sync-models` | Refreshes the LLM model registry; can be protected with `CRON_SECRET` |
| `src/components/` | Client UI: wizards (`DynamicAgentWizard.tsx`, about 2.4k lines; `IntakeWizard.tsx`), launcher (`AgentCategoryLauncher.tsx`), modals, legacy shoe/biomechanics views |
| `src/components/ui/` | Small primitives: Button, Card, Badge, Toast |
| `src/components/auth/` | Google login and client-ID modals |
| `src/lib/agent/` | Domain logic: universal agent schema, domain parameter discovery (about 4.6k lines of heuristics), Luke prompt, LLM service, model discovery, chat intent classifier, state machine, quota, Supabase/localStorage storage services, managed agent registry |
| `src/lib/agent/tools/` | Simulated tools (`scan-eshops.ts` with a static European shoe catalog; `search-forums.ts`) |
| `src/lib/auth/` | `AuthContext` (Google sign-in, user sync to Supabase), `VaultService` (BYOK key storage), `admin-check.ts` |
| `src/lib/i18n/` | `I18nContext` and the central `translations.ts` dictionary (cs/en) |
| `src/lib/theme/` | Theme/colour-mode context |
| `src/lib/feedback/` | Feedback service backed by the Supabase `feedback` table |
| `src/lib/storage/profile-storage.ts` | In-memory, per-process session store (biomechanical profile and messages) |
| `src/lib/supabase.ts` | Shared Supabase client; falls back to a hardcoded default URL and publishable key |
| `src/lib/version.ts` | `APP_VERSION`, rewritten by the version-bump script |
| `src/security/__tests__/` | Release security and sanity test suite |
| `src/types/` | Ambient type declarations (`stripe.d.ts`) |
| `supabase/` | `schema.sql` (legacy schema) and dated SQL migrations |
| `agents/` | Markdown agent definitions; `shoe-recommender-agent.md` is read and written at runtime |
| `SPEC/agents/LUKE_RESEARCH_AGENT.md` | Specification for the Luke research agent |
| `scripts/` | `bump-version.mjs`, a Luke stress test (`luke_stress_test_100.ts`) with golden JSON baselines, and many one-off Python fix/i18n scripts |
| `docs/` | PRD, product vision, architecture designs and diagrams, archived BMAD framework material (`docs/archive/bmad-legacy`) |
| `public/` | Icons, logos, guide screenshots, demo videos, a mockup HTML file |

## Entry points
- `src/app/layout.tsx`: root layout. Wraps the app in `I18nProvider`, `AuthProvider` and `ThemeProvider`, adds Vercel Analytics, SEO/JSON-LD metadata, and a colour-mode bootstrap script.
- `src/app/page.tsx`: home page (about 1.8k lines). Main app shell; calls `/api/agent/chat`.
- `src/app/luke/page.tsx`: "Luke Lab" page; calls `/api/agent/research-parameters`. `next.config.ts` redirects `/luke-lab` here.
- `src/app/guide/page.tsx`: how-it-works guide.
- `src/app/aire/page.tsx`: slide-style presentation page about the AIRE framework.
- `src/app/material/page.tsx`: Material redesign preview.
- `src/app/admin/feedback/page.tsx`: admin feedback management. Access is gated by `isUserAdmin`.

API routes:
- `POST /api/agent/chat`: conversational LLM chat. Uses the BYOK key or an env key; has provider-specific error messages.
- `POST /api/agent/research-parameters`: Luke parameter research, using a server Gemini key only.
- `POST /api/agent/generate-wizard`: builds the wizard.
- `POST /api/agent/evaluate-universal-agent`: evaluates wizard answers.
- `POST /api/agent/evaluate-form`: evaluates the legacy shoe intake form.
- `POST /api/agent/test-key`: validates a BYOK key.
- `GET|POST /api/agent/definition`: reads or writes `agents/shoe-recommender-agent.md` on disk.
- `GET /api/agent/profile`: in-memory session profile.
- `GET /api/auth/config`: Google client ID.
- `GET|POST /api/cron/sync-models`: model registry sync.

## Data model
The Supabase tables, as found in the SQL files:
- `users`: `id` (TEXT, the Google `sub`), unique `email`, `name`, `avatar_url`, `preferred_locale` (default `cs`), `preferred_font`, timestamps.
- `agents`: per-user agent definitions. `user_id` → users, `agent_slug` (unique per user), `name`, `category`, `icon`, `status`, `is_purchased`/`purchased_at`, `definition` JSONB.
- `chat_threads`: one thread per (`user_id`, `agent_slug`), optional `agent_id` → agents, `title`, `is_active`.
- `chat_messages` (migration version): `thread_id` → chat_threads, `user_id`, `role`, `content`, `product_metadata` JSONB. The legacy `schema.sql` defines a different, session-based `chat_messages` with `tool_calls`/`tool_results`.
- `user_rag_facts`: personal memory facts: `category`, `fact_key` (unique per user), `fact_value`, `confidence` (default 90), `is_enriched`, `source_query`.
- `user_prompts`: generated prompts per user and agent slug: `prompt_text`, `answers_summary`, `provider_id`.
- `pinned_products`: `user_id`, `agent_slug`, `product_name` (unique per user and slug), `product_data` JSONB.
- `parameter_cache`: shared cache for Luke research results: `cache_key` (unique), `raw_query`, `analysis` JSONB, `locale`, `usage_count`, `expires_at` (+30 days). Anyone can read rows that have not expired; only `service_role` can write.
- `feedback`: `email`, `name`, `category`, `message`, `status` (`new`/`in_progress`/`resolved`), `admin_notes`, `app_version`. Anyone can insert. Owners and a hardcoded list of admin emails can read; only the admins can update.
- Legacy tables, only in `schema.sql`: `user_sessions`, `biomechanical_profiles`, `user_agents` (also created in migration `20261003`, which uses permissive `USING (true)` policies).

Row-level security:
- Migration `20261008` tightens RLS so users can only reach their own rows. A row matches when `auth.uid()`, the JWT `user_metadata.sub`, or the JWT email equals the row's owner.

Data that lives outside the database:
- Server process memory: the biomechanical profile and session messages (`ProfileStorageManager`) and an L1 cache for research results.
- Browser `localStorage` (keys prefixed `bairight_`): user session, vault keys, agents, chats, RAG facts, search history, prompts and quota.
- BYOK API keys are never stored in the database; the SQL comments state this explicitly.

## Commands (build, test, lint, dev)
| Purpose | Command |
|---|---|
| Install | `npm ci` (`package-lock.json` is present; the `prepare` script sets `core.hooksPath` to `.githooks`) |
| Dev | `npm run dev` (`next dev`) |
| Build | `npm run build`; start with `npm start` |
| Test | `npm test` (`vitest run`); also `test:watch`, `test:all` (`tsc --noEmit && vitest run`), `test:security` / `test:sanity`, `test:consistency` (Luke golden-10; `:update` sets `UPDATE_GOLDEN_10=true`) |
| Lint | `npm run lint` (`next lint`). There is no ESLint config or dependency in the repo. |
| Type check | `npx tsc --noEmit` |
| Version bump | `npm run bump:patch`. The pre-commit hook also runs it automatically when changes are staged, and stages `package.json` and `src/lib/version.ts`. |

## Conventions
- Tests sit in `__tests__/` folders next to the code they cover (`*.test.ts` / `*.test.tsx`). Vitest runs with jsdom and globals, uses `vitest.setup.ts` and a 15 s timeout.
- Imports use the `@/` alias for `src/`.
- User-facing strings are meant to come from `src/lib/i18n/translations.ts` with cs/en parity. Many API routes still contain inline `locale === 'en' ? … : …` strings.
- Code comments and log messages are often written in Czech.
- Client components carry `"use client"`. Service modules are static-method classes or plain functions in `src/lib/agent/*-service.ts`.
- Persistence pattern: write to `localStorage` first, then sync to Supabase as a best effort and swallow errors.
- LLM provider IDs are `google_gemini`, `openai_gpt4o` and `anthropic_claude` (plus `bairight_core` in `real-llm-service`). Anthropic keys can be entered as `KEY:wrkspc_ID`.
- Repo docs (`AGENTS.md`) say that Luke changes must keep three things in sync: `SPEC/agents/LUKE_RESEARCH_AGENT.md`, `src/lib/agent/luke-agent-prompt.ts` and the research-parameters route, with tests under `src/lib/agent/__tests__/`.
- Design rule stated in `AGENTS.md`: a typography-driven Material UI with no emojis and no decorative icon containers.
- Security headers (HSTS, X-Frame-Options DENY, etc.) are set globally in `next.config.ts`. `images.remotePatterns` allows any HTTPS host.

## Open questions
- **Default locale:** sources disagree. `AGENTS.md` says English is primary, `.agents/rules/localization.md` says Czech, and the code defaults to `cs` (chat route, DB) or `en` (research route) depending on the file.
- **`user_search_history`:** `user-rag-history-service.ts` writes to this table, but no migration creates it.
- **`pinned_products`:** the table exists, but no code in `src/` queries it directly. Pins may live only in `localStorage`.
- **Which schema is canonical:** `schema.sql` and the migrations define `chat_messages` differently. It is unclear which one the deployed database uses, and whether the legacy `user_agents`, `user_sessions` and `biomechanical_profiles` tables are still used.
- **Admin authorisation:** it is client-side only, through the `NEXT_PUBLIC_ADMIN_EMAILS` variable plus a hardcoded list. Google JWTs are decoded on the client without verification. There is no Supabase Auth session for the RLS policies to rely on, so it is unclear how `auth.jwt()`-based policies are satisfied when the app uses the anon key.
- **Hardcoded fallbacks:** `src/lib/supabase.ts` contains a fallback Supabase URL and publishable key. Is that intended for production?
- **Unauthenticated file write:** `POST /api/agent/definition` writes `agents/shoe-recommender-agent.md` to disk with no authentication. This won't persist on serverless hosting.
- **Cron:** `/api/cron/sync-models` lets anyone call it when `CRON_SECRET` is unset. There is no `vercel.json` cron configuration in the repo.
- **Parameter cache:** the research route imports `parameter-cache-service`, but its comments say it always runs live with "zero caching". It is unclear whether `parameter_cache` is still read or written.
- **Lint:** `next lint` will likely prompt for setup or fail, because no ESLint config or dependency exists.
- **Legacy state:** `ProfileStorageManager` is in-memory per process, so state is lost across serverless instances. Is the legacy shoe and biomechanics flow (IntakeWizard, evaluate-form, profile route, agent-executor) still live?
- **Other tooling:** the purpose and status of `.gemini/antigravity/mcp_config.json`, the AIRE `SPEC/` entries listed in `.gitignore`, and the archived BMAD material is unclear.
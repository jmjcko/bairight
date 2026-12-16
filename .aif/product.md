# Product context

<!-- Read by the Kiln Product Manager agent for every ticket. -->

## Product overview

bAIright (package name 'orthostride-shopper') is a Next.js 15 App Router + React 19 + TypeScript web app that acts as a bilingual (cs/en) AI shopping consultant and prompt-engineering tool. A user query goes to the 'Luke' research agent (server-side Gemini), which finds the decision parameters for the product domain. A dynamic wizard collects answers, the answers are compiled into a prompt and evaluated, and a conversational chat follows; the chat can use Gemini, OpenAI or Anthropic through a bring-your-own key that is obfuscated in localStorage, or server env keys. Data is stored in localStorage first and synced as a best effort to Supabase Postgres (users, agents, chat threads and messages, RAG facts, prompts, pinned products, parameter cache, feedback), protected by RLS. Sign-in is Google Identity Services handled on the client. The app evolved from a running-shoe/podiatry recommender, so legacy shoe and biomechanics modules remain. Tests use Vitest + React Testing Library in __tests__ folders.

## Vision

For people who buy products, gear and goods want to avoid costly mistakes, bAIright is an incorruptible AI personal shopper that puts anatomy, biomechanics and safety ahead of sales quotas. Unlike generic product selectors, it asks the questions that matter for the domain and explains why each recommendation fits. It started with footwear and is meant to expand to other categories, such as orthotics, recovery gear, ergonomic workstations and sports equipment, through the universal agent flow.

## Problem

People are lazy and they are not able to use the AI with detailed prompts, when they chose a product they usually do not consider all the parameters that should be taken into account for the right selection for their needs. Shoppers also face misinformation and commercial bias. More broadly, people do not know which parameters to weigh when buying a technical product, and they lack a good prompt to hand to an AI assistant.

## Personas

1. General online shopper (guessed from the universal agent flow): wants to buy in any product category, does not know which parameters matter, and wants Luke and the wizard to guide them. They may use their own LLM key (BYOK).
2. People with minimal AI experience
3. Czech-speaking and English-speaking users: choose the UI language, and both get full parity.
4. Product owner and admin (Jan Mynar): reviews user feedback in the admin page and maintains the Luke agent.

## Design direction

A serious, ultra-clean, typography-driven Google Material Design look: Soft Neutral Canvas #f4f6f8, white cards #ffffff, Deep Slate #263238, and Material Blue #01579b and #e1f5fe accents. There are no emojis or emoticons, no decorative icon boxes or avatar containers, and no icon clutter in headers. Only functionally required indicators are allowed, such as collapse chevrons and a copy checkmark. The app uses Tailwind v4 with Material tokens in globals.css, and Space Grotesk and Inter Tight fonts.

## Language and tone

The UI is bilingual. English (en) is the primary default per AGENTS.md, and Czech (cs) is fully supported. Every feature, modal, button, prompt and test must exist in both languages with parity, and user-facing strings go through src/lib/i18n/translations.ts. Technical communication is in English or Czech by user preference. Sources disagree on the default locale (.agents/rules/localization.md says Czech, and parts of the code default to cs), so this needs confirming. The tone is expert, serious and transparent, not playful.

## Content rules

Recommendations must be medically and biomechanically grounded, must respect the user's brand bans and preferences, and must warn about contraindications. In addition they should be professionally verified by forums, recommendations and people experience on the internet.
BYOK API keys must never be stored in the database or leaked in the client bundle, and the code must follow CodeGuard and OWASP guidance. Quality gates are zero TypeScript errors and a 100% passing test suite. Changes to Luke must keep SPEC/agents/LUKE_RESEARCH_AGENT.md, the prompt and the research route in sync. Known privacy and security gaps to treat as unacceptable: unauthenticated file write in /api/agent/definition, client-side-only admin checks, and an open cron route when CRON_SECRET is unset.

## Out of scope

None — the docs state no product-level non-goals. One boundary is stated: the UI must not use emojis or decorative icons.


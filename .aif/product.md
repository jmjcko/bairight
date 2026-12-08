# Product context

<!-- Read by the AIF Product Manager agent for every ticket. -->

## Product

bAIright (package name 'orthostride-shopper') is a Next.js 15 App Router + React 19 + TypeScript web app that acts as a bilingual (cs/en) AI shopping consultant and prompt-engineering tool. A user query goes to the 'Luke' research agent (server-side Gemini), which finds the decision parameters for the product domain. A dynamic wizard collects answers, the answers are compiled into a prompt and evaluated, and a conversational chat follows; the chat can use Gemini, OpenAI or Anthropic through a bring-your-own key that is obfuscated in localStorage, or server env keys. Data is stored in localStorage first and synced as a best effort to Supabase Postgres (users, agents, chat threads and messages, RAG facts, prompts, pinned products, parameter cache, feedback), protected by RLS. Sign-in is Google Identity Services handled on the client. The app evolved from a running-shoe/podiatry recommender, so legacy shoe and biomechanics modules remain. Tests use Vitest + React Testing Library in __tests__ folders.

## Audience

## Language and tone

## Content rules

## Out of scope

---
id: 1
title: User can select how many items are recommended (3, 4 or 5) at the end of the
  wizard
type: FEATURE
depth: deep
ai_feature: true
size: L
cost_estimate_usd: 13.0
factory_standard_version: 3
approved_at: '2026-12-16T20:35:05+00:00'
---
# #1 User can select how many items are recommended (3, 4 or 5) at the end of the wizard
## Context
The agent always recommends 3 items. Shoppers differ: some want a tight choice to decide fast, others want more options to compare. The wizard already collects everything else, so its last step is the natural place to ask for the list size.
## Problem
The number of recommendations is fixed at 3. Users who want more alternatives, or a tighter choice, cannot change it and can only ask again in the chat. The number 3 is also built into several prompts, fallback answers and result views, so passing a new number into the compiled prompt alone would not work. Scope note: following the review, this ticket is kept minimal. Usage statistics, a 'fewer items found' notice, cutting off answers that are too long, live-run percentage checks and a search for leftover 3s are not part of it. Whatever the model returns is shown as is. This also replaces the earlier decision to build every screen in one ticket, so only the places that need the count to work are covered.
## User stories
- US-1: As a shopper, I want to choose at the end of the wizard whether I get 3, 4 or 5 recommendations, so that the list fits how many options I want to compare.
- US-2: As a shopper who changes nothing, I want to get 3 recommendations as before, so that my experience stays simple.
- US-3: As a Czech- or English-speaking user, I want the selector and the resulting list to be fully available in my language, so that I understand the choice.
## Hypothesis
Users who change the default receive a list of the size they chose, and the wizard stays as easy to complete as with the fixed 3.
## Requirements
- FR-1: The last wizard step shows a selector with the values 3, 4 and 5, with 3 preselected. It has a label and a one-line hint that make clear the number means recommended products. It has no icons or emojis and follows the Material style.
- FR-2: The chosen number appears in the summary shown before the wizard is submitted.
- FR-3: If the user goes back and changes answers, the chosen number is kept.
- FR-4: The chosen number is part of the wizard answers and is saved and restored together with them. A new wizard always starts at 3, and a saved or restored session without the value uses 3. The choice is not remembered across new sessions.
- FR-5: The chosen number is passed to every place that currently demands exactly 3 recommendations: the system prompts, the Czech and English result headings, the mock and fallback answers, the ranking of the answer, and the chat-intent handling. The agent is asked for exactly the chosen number of items, each with the reason it fits and its warnings, and never for more.
- FR-6: The chat route and the evaluate-universal-agent route validate the number on the server. Any value other than 3, 4 or 5, or a missing value, becomes 3. The number is never taken as free text. Own-key and server-key chats behave the same.
- FR-7: The result shows whatever the model returns. The ranking, pinned and leaderboard views and their labels handle 3 to 5 items and do not say 'Top 3' when another number was chosen. If fewer items come back than requested, they are shown as they are, with no extra notice.
- FR-8: The legacy shoe intake flow keeps its current behaviour and is not changed by this feature, unless it shares the same final wizard step.
- NFR-1: All new texts (label, hint, summary line, result labels) exist in Czech and English through the translation file, with full parity.
- NFR-2: The selector can be used with the keyboard alone and is announced correctly by a screen reader.
- NFR-3: No new personal data is stored and no extra model calls are made. The longer answer (at most 5 items) is the only added cost.
## AI behaviour
### Contract
Input: the wizard answers plus a count of 3, 4 or 5. Output: a ranked list of that many items, each with the reason it fits and its contraindication warnings. The count is never exceeded. When the category is narrow, the model may return fewer items and must not pad the list with poor matches.
### Failures
The model returns more or fewer items than requested. Quality drops toward the end of a longer list, with weakly fitting or invented items. Contraindication warnings are dropped for the added items. Fallback in this ticket: the result is shown as returned, with no notice and no cutting. Padding with poor matches is never the intended behaviour.
### Evals
- EVAL-1: With a stubbed model, build the prompt for counts 3, 4 and 5 in both languages and check that it asks for exactly that many items and contains no leftover demand for 3.
- EVAL-2: With a stubbed model answer of 3, 4 and 5 items, check that every item shows its reason and its warnings and that all items appear in the result views.
- EVAL-3: Sampled live check, judged by a person: run the same query with 3, 4 and 5 in cs and en, and compare the item count, the reasons and warnings, and whether the first 3 items stay broadly consistent. No percentage threshold is set in this ticket.
- EVAL-4 [probe]: Probe: the stubbed model returns fewer items than requested (a narrow category). The result must show those items without error and without padding.
- EVAL-5 [probe]: Probe: the request carries an invalid count (0, 7, text, missing). The server must treat it as 3 and the prompt must ask for 3 items.
- EVAL-6 [probe]: Probe: the stubbed model returns more items than requested. The result shows what came back and nothing breaks; this is a known limit of this minimal ticket.
## Non-goals
- Allowing counts other than 3, 4 or 5, or free numeric input
- Changing the legacy shoe intake form unless it shares the same final wizard step
- Remembering the choice across sessions or accounts
- Not in this ticket: Ask for more or fewer in the chat
- Not in this ticket: Show 3 first with a 'show more' action
- Not in this ticket: Remember the last chosen count
## Assumptions
- Who it is for: General online shoppers, including people with little AI experience, who use the universal agent flow in Czech or English. Some want a shorter list and some want more options to compare.
- Job to be done: Get a shortlist of the right size for my own decision: a narrow one if I want to decide fast, a wider one if I want to compare.
- The problem: The number of recommendations is fixed at 3. Users who want more alternatives, or a tighter choice, cannot change it. They can only ask again in the chat.
- Stories: See proposals.stories.
- Expected result: See proposals.hypothesis.
- Screen states: A selector with 3, 4 and 5 sits on the last wizard step, with 3 preselected. It is labelled in cs and en, with no icons or emojis, in the Material style. Loading, error and success states are the existing wizard states. The chosen number appears in the summary before submit. If the AI returns fewer items than requested, the result still shows what it found.
- Edge cases: The user goes back and changes answers, and the selection is kept. A missing or invalid value falls back to 3. The result has fewer items than requested because the category is narrow. BYOK and server-key chats behave the same. Saved or restored sessions without the value use 3.
- Quality needs: Fully bilingual through src/lib/i18n/translations.ts. The selector works with the keyboard and a screen reader. The value is validated on the server and is not sent as free text. No new personal data is stored.
- Risk: is it worth it: Most users may never change the default, so the benefit is small. Showing more items may weaken the single clear recommendation that the product promises.
- Risk: is it usable: Users may not understand what the number refers to, such as products versus parameters. The last wizard step could feel heavier. The label and a one-line hint must make it clear.
- How we will know: Record the chosen count when the wizard is submitted. Compare how often 3, 4 and 5 are chosen, how often the result has fewer items than requested, and whether users who pick a higher number ask follow-up questions in the chat.
- Size check: Small and independent: one new wizard field and one prompt parameter. See proposals.invest.
- Alternatives: See proposals.ideas.
- AI: what it promises: Input: the wizard answers plus a count of 3, 4 or 5. Output: a ranked list with exactly that many items, each with the reason it fits, or fewer with a stated reason when not enough items qualify. The count is never exceeded.
- AI: how it can fail: The model returns more or fewer items than requested. Quality drops toward the end of a longer list, with weakly fitting or invented items. Contraindication warnings are dropped for the added items. Fallback: show the result as returned and say that fewer fitting items were found. Never pad the list with poor matches.
- AI: how we check it: Run the same query with 3, 4 and 5 and check that the item count matches. Check that every item keeps its reason and warnings. Check that the first 3 items stay consistent across the three runs. Test a narrow category with few real options. Run the cases in both cs and en.
- AI: cost and speed: A longer output costs somewhat more tokens and takes slightly longer. The maximum of 5 keeps the increase small, and no extra model calls are made.
## Decisions
- Where should the record of the chosen number and of short results be kept, and who may see it? → Leave the ticket as it is
- Do you want to build the whole change in one go, or first ship only the selector, the prompt and the result list and leave the other screens (pinned view, leaderboard, chat intent) for a second ticket? → Everything in one ticket
## Acceptance criteria
### AC-1 [auto] (US-1, US-2, FR-1)
- **Given** the user reaches the last wizard step
- **When** the step is shown
- **Then** a selector with 3, 4 and 5 is visible, 3 is preselected, and it has a label and a one-line hint
### AC-2 [auto] (US-1, FR-2)
- **Given** the user selects 5 on the last step
- **When** the summary before submit is shown
- **Then** the summary shows the chosen number 5
### AC-3 [auto] (FR-3)
- **Given** the user selected 4 and went back to change an answer
- **When** the user returns to the last step
- **Then** 4 is still selected
### AC-4 [auto] (US-2, FR-4)
- **Given** a saved or restored session without a count, or a brand new wizard
- **When** the wizard opens or the session is restored
- **Then** the count is 3
### AC-5 [auto] (US-1, FR-5, EVAL-1)
- **Given** a wizard with the count 3, 4 or 5, in Czech and in English
- **When** the prompts and fallback answers are built
- **Then** they ask for or show exactly that many items and no heading or instruction still says 3
### AC-6 [auto] (US-2, FR-6, NFR-3, EVAL-5)
- **Given** a request to the chat route or the evaluate-universal-agent route with a count of 0, 7, text or none
- **When** the server handles it
- **Then** the count used is 3
### AC-7 [auto] (FR-6)
- **Given** a valid count of 4 sent with an own key and with a server key
- **When** each chat request is handled
- **Then** both paths use the count 4 in the same way
### AC-8 [auto] (US-1, FR-7, EVAL-2)
- **Given** a stubbed model answer with 5 items
- **When** the result is shown
- **Then** the ranking, pinned and leaderboard views show 5 entries, each with its reason and warnings, and no label says 'Top 3'
### AC-9 [auto] (FR-7, EVAL-4)
- **Given** a stubbed model answer with fewer items than requested
- **When** the result is shown
- **Then** the returned items are shown without error, without padding and without an extra notice
### AC-10 [auto] (FR-7, EVAL-6)
- **Given** a stubbed model answer with more items than requested
- **When** the result is shown
- **Then** the returned items are shown and nothing breaks
### AC-11 [auto] (FR-8)
- **Given** the legacy shoe intake flow
- **When** it is run as before this change
- **Then** its behaviour and existing tests are unchanged
### AC-12 [auto] (US-3, NFR-1)
- **Given** the UI language is Czech or English
- **When** the selector, hint, summary line and result labels are shown
- **Then** each text comes from the translation file and exists in both languages
### AC-13 [auto] (NFR-2)
- **Given** the selector on the last step
- **When** the user changes the value with the keyboard only
- **Then** every value can be reached and selected, and the control has an accessible name and a visible selected state
### AC-14 [auto] (NFR-3)
- **Given** a wizard submitted with a count
- **When** the data saved and the model calls made are inspected
- **Then** no new personal data is saved and only one model call is made per request
### AC-15 [human] (FR-1, NFR-1)
- **Given** the last wizard step in the product, in Czech and in English
- **When** a person reads the label and hint
- **Then** it is clear that the number means recommended products, the step does not feel heavy, and there are no icons or emojis
### AC-16 [human] (US-1, US-3, EVAL-3)
- **Given** the same query run live with 3, 4 and 5 in Czech and in English
- **When** a person reviews a sample of the results
- **Then** the item counts match what was chosen, every item has a fitting reason and warnings, and the first 3 items are broadly consistent
## Architecture impact
The count becomes one more field in the universal-agent wizard answers state. DynamicAgentWizard owns the last step, and IntakeWizard (the legacy shoe flow) does not share it, so the shoe flow stays out of scope. The count goes from the wizard into the compiled prompt and the request bodies for chat and evaluate-universal-agent. Both routes validate it with one shared helper, for example `normalizeRecommendationCount(x)`, which returns an integer from 3 to 5 and falls back to 3. The helper would live in universal-agent-schema.ts or a small new module. The hard-coded 3 is parametrised in these places: the system prompts and the cs/en headings in universal-agent-schema.ts and chat/route.ts (about 18 hits), the mock and fallback answers, ranking-parser.ts (the slice(3) / 'top 3' header filter), the cutoff in real-llm-service.ts, the regexes in chat-intent-classifier.ts, and the labels in page.tsx. The count is stored with the wizard answers and the thread data in localStorage. A missing value defaults to 3, and the stored value needs no new Supabase column or RLS change, because answers are probably saved as JSON. Check this when planning. The selector is a radio group in a fieldset with a legend, and its strings go in src/lib/i18n/translations.ts in cs and en. Per the scope note, nothing is truncated, there is no shortfall notice and there are no statistics, so the result views only need to handle 3 to 5 items. Any change to the Luke or evaluation prompt text must be mirrored in SPEC/agents/LUKE_RESEARCH_AGENT.md. The domain-parameter-discovery.ts hits (22) are probably about parameter counts, not recommendations. Confirm that and leave them alone if so.
## Affected files
- modify `src/components/DynamicAgentWizard.tsx`
- modify `src/components/__tests__/DynamicAgentWizard.test.tsx`
- modify `src/lib/agent/universal-agent-schema.ts`
- modify `src/lib/agent/ranking-parser.ts`
- modify `src/lib/agent/chat-intent-classifier.ts`
- modify `src/lib/agent/real-llm-service.ts`
- modify `src/lib/agent/chat-storage-service.ts`
- modify `src/app/api/agent/chat/route.ts`
- modify `src/app/api/agent/evaluate-universal-agent/route.ts`
- modify `src/app/page.tsx`
- modify `src/lib/i18n/translations.ts`
- modify `SPEC/agents/LUKE_RESEARCH_AGENT.md`
- modify `src/lib/agent/__tests__/chat-intent-classifier.test.ts`
- modify `src/lib/agent/__tests__/chat-route-locale-and-compiled-prompt.test.ts`
- modify `src/lib/agent/__tests__/universal-agent.test.ts`
- create `src/lib/agent/__tests__/recommendation-count.test.ts`
## Risks
- The hard-coded 3 is spread across about 70 hits in 12 files. A missed prompt or fallback would silently keep demanding 3 items. The ticket drops the grep check, so the stubbed-prompt tests (EVAL-1) are the only guard. They must cover every prompt builder in both languages.
- The chat-intent classifier regexes match only the literal 3 / tři / three. The ticket does not say what a chat request such as 'give me 5' should do, so the behaviour needs a decision. The safest default is to keep the wizard count and leave the classifier's matching unchanged.
- The ranking parser may drop items 4 and 5 through its slice or header filter. Fix this and test it with a 5-item stub.
- Item 3 of the requirements says 'every place that currently demands exactly 3', but the legacy shoe flow, IntakeWizard and evaluate-form, is out of scope. The routes and shared prompts that both flows use must not change shoe behaviour. Only pass the count on the universal path, and keep the default at 3.
- If the chat route also builds prompts for shoe threads, the default must produce byte-identical output when no count is given. This keeps existing tests green.
- Changes to the Luke or evaluation prompts have to stay in sync with SPEC/agents/LUKE_RESEARCH_AGENT.md.
- Old saved sessions have no count. Restore must default them to 3.
- Longer answers with 4 or 5 items may hit the max-token limits for some models and providers (BYOK Gemini, OpenAI, Anthropic). With no truncation in this ticket, the answer could be cut off by the provider.
- The ticket now says 'no warnings invented'. For items with no contraindication, define what the item shows, for example an omitted or neutral line.
## Technical notes
- Scope default: apply the count to the universal agent flow (DynamicAgentWizard to evaluate-universal-agent) only; the legacy shoe form is untouched.
- Validate the count on the server as an integer from 3 to 5 and fall back to 3 when it is missing or invalid.
- Add the strings for the selector to src/lib/i18n/translations.ts in both cs and en.
- If the prompt text of the research or evaluation agent changes, keep SPEC/agents/LUKE_RESEARCH_AGENT.md, the prompt and the route in sync.
- Add tests in __tests__ for the selector and for the count being passed into the prompt.
- Requirements: FR-1 and FR-11 do not say which wizard has the "last step". The repo has a legacy shoe wizard in IntakeWizard.tsx and a separate dynamic or universal flow in page.tsx. The ticket's condition "unless it shares the same final wizard step" leaves the scope open. — Have the architect name the component that owns the final step and decide whether the shoe flow shares it. Then state one ru
- Requirements: FR-5 and FR-6 say "every place that assumes 3" but give no list. The repo has many such places, and the ACs do not cover all of them. — List the files that must change in the ticket, or add an AC that fails if a grep for fixed-3 patterns in non-test code finds anything. The ranking parser (slice 3, 'top 3' header filter) and the real-llm-service cutoff need their own ACs.
- Requirements: The chat-intent handling is under-specified. The classifier regexes match only the literal "3 / tři / three". AC-8 says the classifier must "not fall back to 3" but does not say what behaviour is expected. Examples: a user typing "give me 5 recommendations" in chat, or asking for a number different from the wizard count. — State whether the "give me N recommendations" intent now matc
- Requirements: FR-9 has the model emit exactly N items but also lets the app cut the answer. The ticket does not say how an "item" is counted in a free-text markdown or streamed answer, nor how cutting affects the rest of the text (summary, disclaimers, contraindication notes after the list). It leaves the server or client decision to the architect, but AC-12 and AC-13 depend on it. — Specify what
- Requirements: FR-3 and FR-10 assume storage that is not described. The count and the shortfall flag go into "the thread or session data that is already stored", but no field, local or Supabase, is named. AC-6 requires restored threads to keep their count, and AC-16 requires a stored flag, without saying whether the Supabase schema or RLS changes. — Name the thread record and decide whether a Supab
- Acceptance criteria: AC-10 and AC-11 are too coarse. The ticket requires server validation on "at least" the chat route and the universal-agent evaluation route, but the repo also has evaluate-form and generate-wizard routes that build prompts. The route list is left open and not testable. — List every route that gets the count and say whether evaluate-form (shoe) is in or out. Put one shared vali
- Acceptance criteria: AC-14 requires "a contraindication warning" on every item, but for many domains (generic products, ergonomic gear) there may be no real contraindication. The criterion can force invented warnings, which conflicts with the product's rule against invented content. It also conflicts with FR-9 about fewer items. — Say what an item shows when a product has no contraindication, such
- Acceptance criteria: AC-15 and the hypothesis use thresholds the proposal never approved (95%, 90%, 20 runs) and mix several checks into one human criterion. With 20 runs per count and language, one miss is 5%, so "at least 95%" means zero misses. Compare the first-3-items check: 90% of 20 allows 2 misses. The ticket also admits the thresholds are "to be confirmed", so the criterion cannot be clos
- Acceptance criteria: AC-20 is a [human] criterion on wording, tone and look. AC-1 already tests the strings exist, so what remains in AC-20 is a design-review check that has no pass rule. "The tone is expert and serious" cannot be decided consistently. — Make the testable parts auto: the strings come from translations.ts in both languages, the hint contains the word for products, and no emoji or i
- Requirements: The ticket does not define the selector's states and layout. There is no rule for the control type (radio group, segmented control, select), the order of the controls relative to the existing final step, the focus order, the disabled state while the wizard is submitting, or the mobile layout. The hint text is not given. — Pick a radio group with a fieldset or legend and name the role
- Requirements: NFR-5 forbids changing the loading, error and success states, but the ticket adds a shortfall notice and a count-based result. A new notice is a new success variant. The ticket also never says what happens when the model returns zero items or when parsing finds no items. — Say that the notice is an addition and not a change to the existing states. Add the zero-item case with its expe
- Requirements: FR-4 and the non-goals conflict slightly. FR-4 says a thread keeps its count, which is a form of remembering. The non-goals say the choice is not remembered across sessions or accounts. Restoring a thread on the same device can read as a contradiction. The non-goals also list the same thing twice ("Remembering the choice across sessions or accounts" and "Remember the last chosen coun
- Requirements: Several statements are not testable as written. "No remaining text demands a fixed 3" (AC-7) has no search rule. "No label says 'Top 3' or otherwise names a fixed number" (FR-6) does not say that the legacy shoe flow, which is out of scope, may keep labels such as 'Top 3'. The ticket's context also says "in many places" without a list. — Limit the rule to the universal flow and its s
- Requirements: The ticket lacks a rule that keeps SPEC/agents/LUKE_RESEARCH_AGENT.md, the prompt and the research route in sync, and a test or doc update for it. FR-5 changes the agent instructions, and the product content rules require that changes to Luke keep these in sync. The rule on BYOK and the prompt content is only partly addressed. — Add a requirement that any change to the Luke prompt al
## Definition of Ready
- [x] [auto] DOR-FORMAT: Ticket matches the factory standard
- [x] [auto] DOR-AC: Has acceptance criteria; FEATURE and BUG have at least one [auto] criterion
- [x] [auto] DOR-AC-IDS: Criterion ids are AC-1…AC-n, unique and in order
- [x] [auto] DOR-FEASIBLE: Architect judged it feasible
- [x] [auto] DOR-SIZE: Size is XS–L (XL must be split)
- [x] [auto] DOR-SIZE-BAND: Size matches the cost estimate
- [x] [auto] DOR-FILES: Affected files listed; modified/deleted files exist, created files do not
- [x] [auto] DOR-DOD: DoD contains every factory and project item; every [auto] item is a factory check or has a command
- [x] [auto] DOR-PROJECT: Project DoR/DoD files are valid
- [x] [auto] DOR-TYPE-SECTIONS: The type's required sections are present and non-empty
- [x] [auto] DOR-CATALOGUE: Every required catalogue item is resolved; no open question, no unapproved assumption
- [x] [auto] DOR-TRACE: Every story, requirement and eval is covered by an acceptance criterion; every criterion covers an id that exists
- [x] [auto] DOR-CRITIC: Every review question answered
- [x] [auto] DOR-AI: An AI feature has at least 5 evals, at least 2 of them failure probes
## Definition of Done
- [x] [auto] DOD-TESTS: All tests pass
- [x] [auto] DOD-AC-TESTS: Every [auto] acceptance criterion has a test that names its id
- [x] [auto] DOD-LINT: Lint passes (skipped if no lint command) (skipped: no lint command)
- [x] [auto] DOD-TYPECHECK: Typecheck passes (skipped if no typecheck command) (skipped: no typecheck command)
- [x] [auto] DOD-BUILD: Build passes (skipped if no build command) (skipped: no build command)
- [x] [human] DOD-HUMAN-AC: Every [human] acceptance criterion is confirmed by the user at Gate 2

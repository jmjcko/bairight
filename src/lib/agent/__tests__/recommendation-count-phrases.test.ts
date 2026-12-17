/**
 * @file recommendation-count-phrases.test.ts
 * @description Ticket #2 — one shared helper words the recommendation count (1–10) in Czech and English,
 * and every place that mentions the count (client prompt, chat route, server summary) uses it.
 *
 * Contract assumed by these tests (exported from `universal-agent-schema.ts`):
 *  - `recommendationCountWording(n, locale)` returns `{ bestProducts, models }`:
 *      cs  1      → { bestProducts: 'nejvhodnější produkt',        models: 'model'  }
 *      cs  2–4    → { bestProducts: '<n> nejvhodnější produkty',   models: 'modely' }
 *      cs  5–10   → { bestProducts: '<n> nejvhodnějších produktů', models: 'modelů' }
 *      en  1      → { bestProducts: 'best product',                models: 'model'  }
 *      en  2–10   → { bestProducts: '<n> best products',           models: 'models' }
 *  - `listCountsBelow(n, orWord)` returns '' for 1, '1' for 2 and an ascending list for 3+.
 *  - `applyRecommendationCountToText(text, n)` rewrites the agent's mission phrase to the FR-8 wording
 *    and leaves unrelated digits alone.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import * as schema from '../universal-agent-schema';
import { PRESET_COFFEE_AGENT, forgeAgentPrompt } from '../universal-agent-schema';
import { ModelDiscoveryService } from '../model-discovery-service';
import { POST as chatHandler } from '@/app/api/agent/chat/route';
import { POST as evaluateHandler } from '@/app/api/agent/evaluate-universal-agent/route';

type Locale = 'cs' | 'en';
type Wording = { bestProducts: string; models: string };

const COUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const EXPECTED: Record<Locale, (n: number) => Wording> = {
  cs: (n) =>
    n === 1
      ? { bestProducts: 'nejvhodnější produkt', models: 'model' }
      : n <= 4
        ? { bestProducts: `${n} nejvhodnější produkty`, models: 'modely' }
        : { bestProducts: `${n} nejvhodnějších produktů`, models: 'modelů' },
  en: (n) =>
    n === 1
      ? { bestProducts: 'best product', models: 'model' }
      : { bestProducts: `${n} best products`, models: 'models' },
};

function wording(n: number, locale: Locale): Wording {
  const fn = (schema as any).recommendationCountWording;
  if (typeof fn !== 'function') throw new Error('recommendationCountWording is not exported from universal-agent-schema');
  return fn(n, locale);
}

const coffeeAnswers = {
  coffee_preference: ['espresso', 'milk_drinks'],
  machine_type: 'automatic_bean_to_cup',
  daily_cups: 5,
  coffee_budget_eur: 600,
};

const CS_MISSION = 'Jsi nezávislý nákupní rádce.\nDoporuč 3 nejvhodnější produkty dostupné na trhu přesně podle požadavků uživatele.';
const EN_MISSION = 'You are an independent shopping advisor.\nRecommend the 3 best products available on the market for the user\'s needs.';

function missionAgent(locale: Locale) {
  return { ...PRESET_COFFEE_AGENT, id: `phrases_${locale}`, systemPrompt: locale === 'cs' ? CS_MISSION : EN_MISSION };
}

function clientPrompt(n: number, locale: Locale): string {
  return forgeAgentPrompt(missionAgent(locale), { ...coffeeAnswers, recommendationCount: n }, [], locale);
}

function stubSingleModelCall() {
  return vi
    .spyOn(ModelDiscoveryService, 'executeWithResilientFailover')
    .mockImplementation(async (params: any) => {
      const r = await params.executeFn('gemini-test-model');
      return { result: r.success ? r.data : null, modelUsed: 'gemini-test-model' } as any;
    });
}

function geminiTextResponse(text: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }),
    text: async () => text,
  } as unknown as Response;
}

function clearServerKeys() {
  for (const k of ['GOOGLE_GEMINI_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY']) vi.stubEnv(k, '');
}

/** System prompt the chat route sends for a wizard-compiled agent prompt (the real flow after the wizard). */
async function chatCompiledPrompt(n: number, locale: Locale): Promise<string> {
  clearServerKeys();
  stubSingleModelCall();
  const fetchMock = vi.fn().mockResolvedValue(geminiTextResponse('### 1. Stub (Match: 90%)'));
  vi.stubGlobal('fetch', fetchMock);
  const agent = { ...missionAgent(locale), systemPrompt: clientPrompt(n, locale) };
  const res = await chatHandler(new NextRequest('http://localhost:3000/api/agent/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: `phr-${Math.random()}`,
      message: locale === 'en'
        ? 'Based on all parameters and rules in your instructions, please recommend your best specific product choices.'
        : 'Na základě všech zadaných parametrů mi prosím navrhni nejlepší konkrétní produkty.',
      agent,
      locale,
      providerId: 'google_gemini',
      apiKey: 'user-own-key',
      recommendationCount: n,
    }),
  }));
  expect(res.status).toBe(200);
  const call = fetchMock.mock.calls.find((c) => String(c[0]).includes('generativelanguage.googleapis.com'));
  expect(call, 'expected a Gemini call').toBeDefined();
  return JSON.parse(String(call![1].body)).systemInstruction?.parts?.[0]?.text || '';
}

async function serverSummary(n: number, locale: Locale): Promise<string> {
  clearServerKeys();
  const res = await evaluateHandler(new NextRequest('http://localhost:3000/api/agent/evaluate-universal-agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      agent: PRESET_COFFEE_AGENT,
      answers: { ...coffeeAnswers, recommendationCount: n },
      recommendationCount: n,
      locale,
    }),
  }));
  expect(res.status).toBe(200);
  const json = await res.json();
  return String(json.summaryAssessment || '');
}

/** Checks the FR-9 sentences (positions "#2 … #n", "at most n models", "not 1, 2 …") for count n. */
function expectCountSentences(
  prompt: string,
  n: number,
  locale: Locale,
  where: string,
  opts: { requireCap: boolean; requireSlots: boolean }
) {
  // no slot number above n (or 0) anywhere
  for (const m of prompt.matchAll(/#(\d+)\b/g)) {
    expect(Number(m[1]), `${where}: "#${m[1]}" is not above ${n}`).toBeLessThanOrEqual(n);
    expect(Number(m[1]), `${where}: "#${m[1]}" is not 0`).toBeGreaterThan(0);
  }
  // slot ranges: only "#2 až #n" / "#2 to #n", and only for n >= 3
  const ranges = [...prompt.matchAll(/#(\d+)\s+(až|to|a|and\/or|and|or|nebo)\s+#(\d+)/g)];
  if (n < 3) {
    expect(ranges.map((r) => r[0]), `${where}: no slot range for ${n}`).toEqual([]);
  } else {
    for (const r of ranges) {
      expect(r[0], `${where}: slot range`).toBe(locale === 'cs' ? `#2 až #${n}` : `#2 to #${n}`);
    }
    if (opts.requireSlots) expect(prompt, where).toContain(locale === 'cs' ? `#2 až #${n}` : `#2 to #${n}`);
  }
  if (n === 1) {
    expect(prompt, `${where}: the extra-slots paragraph is left out for 1`).not.toContain('#2');
  } else if (opts.requireSlots) {
    expect(prompt, `${where}: extra slots start at #2`).toContain('#2');
  }

  // "at most n models" — word form follows FR-8
  const capRe = locale === 'cs' ? /nejvýše\s+(\d+)\s+([^\s.!,;)]+)/g : /no more than\s+(\d+)\s+([^\s.!,;)]+)/g;
  const caps = [...prompt.matchAll(capRe)];
  if (opts.requireCap) expect(caps.length, `${where}: an "at most ${n}" sentence`).toBeGreaterThan(0);
  for (const c of caps) {
    expect(Number(c[1]), `${where}: cap number`).toBe(n);
    const ok = locale === 'cs'
      ? (n === 1 ? /^(?:model|produkt)$/ : n <= 4 ? /^(?:modely|produkty)$/ : /^(?:modelů|produktů)$/)
      : (n === 1 ? /^(?:model|product)$/ : /^(?:models|products)$/);
    expect(c[2], `${where}: "${c[0]}" uses the FR-8 form for ${n}`).toMatch(ok);
  }

  // "not only 1, 2 or …" — ascending list of the counts below n, nothing for 1
  const belowRe = /\b(?:only|pouze|po)\s+((?:\d+(?:\s*,\s*|\s+(?:or|nebo|až|to)\s+|\s*[–-]\s*))*\d+\s+|)(?:distinct\s+)?(?:products?|models?|produkt\w*|model\w*)\b/gi;
  const lists = [...prompt.matchAll(belowRe)].map((m) => (m[1].match(/\d+/g) || []).map(Number));
  if (n === 1) {
    expect(lists, `${where}: no "fewer than" enumeration for 1`).toEqual([]);
  } else {
    expect(lists.length, `${where}: a "fewer than" enumeration`).toBeGreaterThan(0);
    for (const nums of lists) {
      expect(nums, `${where}: enumeration is 1..${n - 1} ascending`).toEqual(Array.from({ length: n - 1 }, (_, i) => i + 1));
    }
  }
  expect(prompt, `${where}: no empty list item`).not.toMatch(/\d,\s*,|(?:only|pouze|po)\s+(?:or|nebo)\s/);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Ticket #2 — shared count wording helper (FR-8)', () => {
  for (const locale of ['cs', 'en'] as const) {
    for (const n of COUNTS) {
      it(`AC-12: recommendationCountWording(${n}, ${locale}) gives the FR-8 phrase and model form`, () => {
        expect(wording(n, locale)).toEqual(EXPECTED[locale](n));
      });
    }
  }

  it('AC-13: listCountsBelow returns nothing for 1, "1" for 2 and an ascending list for 3 and more', () => {
    const fn = (schema as any).listCountsBelow as (n: number, or: string) => string;
    expect(fn(1, 'or')).toBe('');
    expect(fn(1, 'nebo')).toBe('');
    expect(fn(2, 'nebo')).toBe('1');
    expect(fn(3, 'nebo')).toBe('1 nebo 2');
    const ten = fn(10, 'or');
    expect((ten.match(/\d+/g) || []).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(ten).not.toMatch(/,\s*,/);
  });

  for (const n of COUNTS) {
    it(`AC-12: the agent mission phrase is rewritten to the FR-8 wording for ${n} (cs and en)`, () => {
      const apply = (schema as any).applyRecommendationCountToText as (t: string, n: number) => string;
      const cs = apply('Doporuč 3 nejvhodnější produkty dostupné na trhu.', n);
      expect(cs).toContain(`Doporuč ${EXPECTED.cs(n).bestProducts} dostupné na trhu.`);
      const en = apply('Recommend the 3 best products available on the market.', n);
      expect(en).toContain(`Recommend the ${EXPECTED.en(n).bestProducts} available on the market.`);
      const csModels = apply('Tvým úkolem je doporučit 3 nejvhodnější modely běžecké obuvi.', n);
      const csModelPhrase = n === 1 ? 'nejvhodnější model' : n <= 4 ? `${n} nejvhodnější modely` : `${n} nejvhodnějších modelů`;
      expect(csModels).toContain(`doporučit ${csModelPhrase} běžecké obuvi.`);
      if (n !== 3) {
        expect(cs).not.toMatch(/\b3 nejvhodnější/);
        expect(en).not.toMatch(/\b3 best\b/);
      }
    });
  }

  it('AC-12: the mission rewrite leaves unrelated digits alone', () => {
    const apply = (schema as any).applyRecommendationCountToText as (t: string, n: number) => string;
    const text = 'Záruka 3 roky, 3 nejvhodnější produkty, Model 3 a 3 best products for 3 people.';
    const out = apply(text, 7);
    expect(out).toContain('Záruka 3 roky');
    expect(out).toContain('Model 3');
    expect(out).toContain('for 3 people');
    expect(out).toContain('7 nejvhodnějších produktů');
    expect(out).toContain('7 best products');
  });
});

describe('Ticket #2 — prompt uses the FR-8 wording for every count 1–10', () => {
  for (const locale of ['cs', 'en'] as const) {
    for (const n of COUNTS) {
      it(`AC-12: client prompt (${locale}) for ${n} contains "${EXPECTED[locale](n).bestProducts}" and no fixed 3 in the count sentences`, () => {
        const prompt = clientPrompt(n, locale);
        expect(prompt).toContain(EXPECTED[locale](n).bestProducts);
        if (n === 1) {
          expect(prompt).not.toMatch(locale === 'cs' ? /nejvhodnější produkty|nejvhodnějších produktů/ : /\bbest products\b/);
          expect(prompt).not.toMatch(locale === 'cs' ? /\b1 nejvhodnější/ : /\b1 best\b/);
        }
        if (n !== 3) {
          // the count sentences are built from the chosen n, never from a fixed 3
          expect(prompt).not.toMatch(locale === 'cs' ? /\b3 nejvhodnější/ : /\b3 best\b/);
          expect(prompt).not.toMatch(
            locale === 'cs' ? /PŘESNĚ 3\b|nejvýše 3\b|#2 a #3/ : /EXACTLY 3\b|no more than 3\b|#2 (?:and|and\/or|or) #3/
          );
        }
      });
    }
  }
});

describe('Ticket #2 — count sentences at the edges (FR-9)', () => {
  for (const locale of ['cs', 'en'] as const) {
    for (const n of [1, 2, 3, 10]) {
      it(`AC-13: client prompt (${locale}) for ${n}: positions, "at most ${n}" and the fewer-than list follow FR-9`, () => {
        const prompt = clientPrompt(n, locale);
        expectCountSentences(prompt, n, locale, `client ${locale} n=${n}`, { requireCap: n !== 3, requireSlots: true });
        if (n === 1) {
          expect(prompt).not.toContain(locale === 'cs' ? 'Na zbývající pozic' : 'For remaining slots');
        }
        if (n === 2) {
          const line = prompt.split('\n').find((l) => (locale === 'cs' ? /zbývající pozic/ : /remaining slots/).test(l)) || '';
          expect(line, 'the extra-slots line names #2').toContain('#2');
          expect(line).not.toMatch(/#2\s+(?:až|to|a|and|or|nebo)\s+#/);
        }
      });

      it(`AC-13: chat route (${locale}) for ${n}: positions, "at most ${n}" and the fewer-than list follow FR-9`, async () => {
        const prompt = await chatCompiledPrompt(n, locale);
        expectCountSentences(prompt, n, locale, `chat ${locale} n=${n}`, { requireCap: n === 1 || n === 10, requireSlots: false });
      });
    }
  }
});

describe('Ticket #2 — server summary for the results page uses the same wording (FR-8)', () => {
  for (const locale of ['cs', 'en'] as const) {
    for (const n of [1, 2, 4, 5, 10]) {
      it(`AC-14: evaluate-universal-agent summary (${locale}) for ${n} uses "${EXPECTED[locale](n).bestProducts}"`, async () => {
        const summary = await serverSummary(n, locale);
        expect(summary.length).toBeGreaterThan(0);
        expect(summary).toContain(EXPECTED[locale](n).bestProducts);
        expect(summary).toContain(wording(n, locale).bestProducts);
        if (n === 1) {
          expect(summary).not.toMatch(locale === 'cs' ? /\b1 nejvhodnější|nejvhodnější (?:produkty|modely)/ : /\b1 best\b|\bbest products\b/);
        }
        if (n !== 3) expect(summary).not.toMatch(locale === 'cs' ? /\b3 nejvhodnější/ : /\b(?:top|best) 3\b|\b3 best\b/);
      });
    }
  }
});

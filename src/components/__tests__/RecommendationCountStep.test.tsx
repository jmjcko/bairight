/**
 * Ticket #2 — the recommendation count (1–10) is its own last wizard step (index N + 1).
 *
 * Complements the Ticket #2 block in DynamicAgentWizard.test.tsx with the start-step rules (FR-6):
 * one place computes the start step from the initialStepIndex prop, localStorage, the cloud wizardState
 * and the targetValues fallback; the index is clamped to 0..N + 1; completion is recognised by the flag
 * or a completed prompt, never by the index; finishing the wizard saves index N + 1.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { computeAccessibleName } from 'dom-accessibility-api';
import { I18nProvider } from '@/lib/i18n/I18nContext';
import { translations } from '@/lib/i18n/translations';
import { DynamicAgentWizard } from '../DynamicAgentWizard';
import { PRESET_ERGO_CHAIR_AGENT } from '@/lib/agent/universal-agent-schema';
import { AgentStorageService } from '@/lib/agent/agent-storage-service';

const STATES_KEY = 'bairight_agent_wizard_states';
const AGENT_ID = PRESET_ERGO_CHAIR_AGENT.id;
const N = 4; // question step groups of PRESET_ERGO_CHAIR_AGENT
const COUNT_STEP = N + 1;
const TOTAL = N + 2;
const ALL_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const SUBMIT_RE = /Vygenerovat doporučení agenta/i;
const QUESTION_TITLES = [
  'Denní doba strávená sezením',
  'Bolestivá místa a potíže zad',
  'Tělesná výška uživatele',
  'Rozpočet na kancelářskou židli',
];

const evalResponse = {
  agentId: AGENT_ID,
  agentName: 'Ergo',
  category: 'Ergonomics',
  evaluatedAt: new Date().toISOString(),
  summaryAssessment: 'ok',
  recommendations: [{ id: 'r1', brand: 'Herman Miller', model: 'Aeron', matchScore: 95, reasoning: 'fits', pros: ['a'], cons: ['b'] }],
  contraindicationsOrCaveats: [],
  providerUsed: 'stub',
  isLiveAI: false,
};

/** The ergo agent after an edit that left only 2 question step groups (N = 2). */
const twoStepAgent = () => ({
  ...PRESET_ERGO_CHAIR_AGENT,
  questions: PRESET_ERGO_CHAIR_AGENT.questions.slice(0, 2).map((q, i) => ({ ...q, step: i + 1 })),
});

/** All 4 ergo questions grouped into 2 step groups (N = 2, but 4 questions). */
const groupedAgent = () => ({
  ...PRESET_ERGO_CHAIR_AGENT,
  questions: PRESET_ERGO_CHAIR_AGENT.questions.map((q, i) => ({ ...q, step: i < 2 ? 1 : 2 })),
});

function setLocale(loc: 'cs' | 'en') {
  localStorage.setItem('bairight_locale', loc);
  document.cookie = `bairight_locale=${loc}; path=/`;
}

function seedLocal(state: Record<string, any>) {
  localStorage.setItem(STATES_KEY, JSON.stringify({ [AGENT_ID]: state }));
}

function renderWizard(props: Record<string, any> = {}, agent: any = PRESET_ERGO_CHAIR_AGENT) {
  return render(
    <I18nProvider>
      <DynamicAgentWizard agent={agent} {...props} />
    </I18nProvider>
  );
}

function clickContinue(times = 1) {
  for (let i = 0; i < times; i++) fireEvent.click(screen.getByRole('button', { name: /^Pokračovat$/i }));
}

function getCountRadios(): Record<number, HTMLElement> {
  const byValue: Record<number, HTMLElement> = {};
  for (const r of screen.queryAllByRole('radio')) {
    const name = computeAccessibleName(r).trim();
    const m = name.match(/^(10|[1-9])\b/) || (r.getAttribute('value') || '').match(/^(10|[1-9])$/);
    if (m) byValue[Number(m[1])] = r;
  }
  return byValue;
}

function stepCounter(total: number): number | null {
  const text = document.body.textContent || '';
  const m = text.match(new RegExp(`Krok (\\d+) z ${total}\\b`));
  return m ? Number(m[1]) : null;
}

function expectCountStep(total = TOTAL) {
  expect(stepCounter(total), `on step ${total} of ${total}`).toBe(total);
  expect(Object.keys(getCountRadios()).map(Number).sort((a, b) => a - b)).toEqual(ALL_COUNTS);
  expect(screen.getByRole('button', { name: SUBMIT_RE })).toBeInTheDocument();
}

function expectChecked(n: number) {
  const radios = getCountRadios();
  expect(radios[n], `radio for ${n}`).toBeDefined();
  expect(radios[n]).toBeChecked();
  for (const other of ALL_COUNTS.filter((x) => x !== n)) expect(radios[other]).not.toBeChecked();
}

async function submittedCount(): Promise<unknown> {
  fireEvent.click(screen.getByRole('button', { name: SUBMIT_RE }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]).includes('evaluate-universal-agent'));
  expect(call, 'an evaluate-universal-agent call').toBeDefined();
  const body = JSON.parse(call[1].body);
  return body.answers?.recommendationCount ?? body.recommendationCount;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  setLocale('cs');
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => evalResponse } as Response);
  window.alert = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Ticket #2: count step — default, choice and submit', () => {
  it('AC-4: the count step opened for the first time preselects 3 and submitting sends 3', async () => {
    renderWizard();
    clickContinue(COUNT_STEP);
    expectCountStep();
    expectChecked(3);
    expect(await submittedCount()).toBe(3);
  });

  it('AC-5: choosing 1, then 10, going back and forward keeps 10, offers 1–10 and submits 10', async () => {
    renderWizard();
    clickContinue(COUNT_STEP);
    expectCountStep();
    fireEvent.click(getCountRadios()[1]);
    expectChecked(1);
    fireEvent.click(getCountRadios()[10]);
    expectChecked(10);

    fireEvent.click(screen.getByRole('button', { name: /Předchozí krok/i }));
    expect(screen.getByText(new RegExp(QUESTION_TITLES[N - 1]))).toBeInTheDocument();
    expect(Object.keys(getCountRadios())).toHaveLength(0);

    clickContinue();
    expectCountStep();
    expectChecked(10);
    expect(await submittedCount()).toBe(10);
  });
});

describe('Ticket #2: start step from saved state (FR-6, FR-7)', () => {
  for (const saved of [7, 9]) {
    it(`AC-8: an in-progress state saved in localStorage at index N + 1 with count ${saved} reopens the count step with ${saved}`, () => {
      seedLocal({ answers: { daily_hours: 9, recommendationCount: saved }, currentStepIndex: COUNT_STEP, isCompleted: false });
      renderWizard();
      expectCountStep();
      expectChecked(saved);
    });
  }

  it('AC-8: an in-progress cloud wizardState at index N + 1 with count 7 reopens the count step with 7', () => {
    renderWizard({}, {
      ...PRESET_ERGO_CHAIR_AGENT,
      wizardState: { answers: { daily_hours: 9, recommendationCount: 7 }, currentStepIndex: COUNT_STEP, isCompleted: false },
    });
    expectCountStep();
    expectChecked(7);
  });

  for (const bad of [0, 11, 4.5, 'x', null]) {
    it(`AC-8: an in-progress state at index N + 1 with count ${String(bad)} opens the count step with 3`, () => {
      seedLocal({ answers: { daily_hours: 9, recommendationCount: bad }, currentStepIndex: COUNT_STEP, isCompleted: false });
      renderWizard();
      expectCountStep();
      expectChecked(3);
    });
  }

  it('AC-9: initialStepIndex above N + 1 opens the count step, a negative one opens the baseline step', () => {
    renderWizard({ initialStepIndex: 42 });
    expectCountStep();
    cleanup();
    renderWizard({ initialStepIndex: -1 });
    expect(stepCounter(TOTAL)).toBe(1);
    expect(screen.getByText(/Dosavadní zkušenosti & Stávající produkt/i)).toBeInTheDocument();
  });

  it('AC-9: a localStorage index above N + 1 (no initialStepIndex prop) is clamped to the count step', () => {
    seedLocal({ answers: { daily_hours: 9, recommendationCount: 6 }, currentStepIndex: 42, isCompleted: false });
    renderWizard();
    expectCountStep();
    expectChecked(6);
  });

  it('AC-9: a localStorage index inside the range (no initialStepIndex prop) reopens that step', () => {
    seedLocal({ answers: { daily_hours: 9 }, currentStepIndex: 2, isCompleted: false });
    renderWizard();
    expect(stepCounter(TOTAL)).toBe(3);
    expect(screen.getByText(new RegExp(QUESTION_TITLES[1]))).toBeInTheDocument();
  });

  it('AC-9: a cloud wizardState index above N + 1 is clamped to the count step, a negative one to the baseline step', () => {
    renderWizard({}, {
      ...PRESET_ERGO_CHAIR_AGENT,
      wizardState: { answers: { daily_hours: 9, recommendationCount: 8 }, currentStepIndex: 99, isCompleted: false },
    });
    expectCountStep();
    expectChecked(8);
    cleanup();
    renderWizard({}, {
      ...PRESET_ERGO_CHAIR_AGENT,
      wizardState: { answers: { daily_hours: 9 }, currentStepIndex: -4, isCompleted: false },
    });
    expect(stepCounter(TOTAL)).toBe(1);
  });

  it('AC-9: after an agent edit shrinks N to 2, a saved index of the old N + 1 (5) is clamped to the new count step (3)', () => {
    seedLocal({ answers: { daily_hours: 9, recommendationCount: 5 }, currentStepIndex: COUNT_STEP, isCompleted: false });
    renderWizard({}, twoStepAgent());
    expectCountStep(4);
    expectChecked(5);
    cleanup();
    localStorage.removeItem(STATES_KEY);
    renderWizard({}, {
      ...twoStepAgent(),
      wizardState: { answers: { daily_hours: 9, recommendationCount: 5 }, currentStepIndex: COUNT_STEP, isCompleted: false },
    });
    expectCountStep(4);
    expectChecked(5);
  });

  it('AC-9: the targetValues fallback (4 questions in N = 2 groups, not completed) opens a valid resume step, not past N + 1', () => {
    renderWizard({}, {
      ...groupedAgent(),
      systemPrompt: '',
      wizardState: undefined,
      targetValues: { daily_hours: 9, recommendationCount: 9 },
    });
    const step = stepCounter(4);
    expect(step, 'step counter shows "Krok k z 4"').not.toBeNull();
    // resumes at the last question step (N) or the count step (N + 1): index 2 or 3 → "Krok 3/4 z 4"
    expect([3, 4]).toContain(step);
    if (step === 4) {
      expectCountStep(4);
      expectChecked(9);
    }
  });

  it('AC-10: a completed localStorage state with the old last index N and count 4 opens the results and keeps 4', async () => {
    seedLocal({
      answers: { daily_hours: 9, chair_budget: ['mid_tier'], recommendationCount: 4 },
      result: evalResponse,
      isCompleted: true,
      currentStepIndex: N,
    });
    renderWizard({ initialShowResult: true });
    await waitFor(() => expect(screen.getByText(/Kalibrace dokončena|Agent připraven k použití/i)).toBeInTheDocument());
    expect(Object.keys(getCountRadios())).toHaveLength(0);
    expect(screen.queryByRole('button', { name: SUBMIT_RE })).toBeNull();
    const stored = JSON.parse(localStorage.getItem(STATES_KEY) || '{}');
    expect(stored[AGENT_ID]?.answers?.recommendationCount).toBe(4);
  });

  for (const saved of [3, 5]) {
    it(`AC-10: a completed cloud wizardState recognised by its completed prompt (old index N, count ${saved}) opens the results`, async () => {
      const saveSpy = vi.spyOn(AgentStorageService, 'saveAgent');
      renderWizard({ initialShowResult: true }, {
        ...PRESET_ERGO_CHAIR_AGENT,
        wizardState: {
          answers: { daily_hours: 9, recommendationCount: saved },
          result: evalResponse,
          completedPrompt: 'Compiled prompt',
          currentStepIndex: N,
        },
      });
      await waitFor(() => expect(screen.getByText(/Kalibrace dokončena|Agent připraven k použití/i)).toBeInTheDocument());
      expect(Object.keys(getCountRadios())).toHaveLength(0);
      for (const call of saveSpy.mock.calls) {
        const a = call[0] as any;
        if (a?.targetValues && 'recommendationCount' in a.targetValues) expect(a.targetValues.recommendationCount).toBe(saved);
      }
    });
  }

  it('AC-10: a completed state without a count opens the results and uses 3 for the count', async () => {
    const onOpenChat = vi.fn();
    seedLocal({ answers: { daily_hours: 9 }, result: evalResponse, isCompleted: true, currentStepIndex: N });
    renderWizard({ initialShowResult: true, onOpenChat });
    await waitFor(() => expect(screen.getByText(/Kalibrace dokončena|Agent připraven k použití/i)).toBeInTheDocument());
    expect(Object.keys(getCountRadios())).toHaveLength(0);
    const stored = JSON.parse(localStorage.getItem(STATES_KEY) || '{}');
    const kept = stored[AGENT_ID]?.answers?.recommendationCount;
    if (kept !== undefined) expect(kept).toBe(3);
  });

  it('AC-11: finishing the wizard on the count step saves index N + 1 and marks the wizard completed (localStorage and cloud)', async () => {
    const saveSpy = vi.spyOn(AgentStorageService, 'saveAgent');
    const onAssessmentCompleted = vi.fn();
    renderWizard({ onAssessmentCompleted });
    clickContinue(COUNT_STEP);
    expectCountStep();
    fireEvent.click(getCountRadios()[6]);
    fireEvent.click(screen.getByRole('button', { name: SUBMIT_RE }));
    await waitFor(() => expect(onAssessmentCompleted).toHaveBeenCalled());

    const stored = JSON.parse(localStorage.getItem(STATES_KEY) || '{}')[AGENT_ID];
    expect(stored?.isCompleted).toBe(true);
    expect(stored?.currentStepIndex).toBe(COUNT_STEP);
    expect(stored?.answers?.recommendationCount).toBe(6);

    const completedSaves = saveSpy.mock.calls.map((c) => (c[0] as any)?.wizardState).filter((w) => w?.isCompleted);
    expect(completedSaves.length, 'a completed wizardState is synced').toBeGreaterThan(0);
    for (const w of completedSaves) expect(w.currentStepIndex).toBe(COUNT_STEP);
  });
});

describe('Ticket #2: texts with the count and the new step texts', () => {
  it('AC-15: "Top {count}" texts keep the digit for 1 and 10 (no word forms)', () => {
    const fill = (s: string, n: number) => s.replace('{count}', String(n));
    const rc = (loc: 'cs' | 'en') => (translations as any)[loc].recommendationCount;
    expect(fill(rc('en').leaderboardTitle, 1)).toBe('Top 1 Recommendations');
    expect(fill(rc('en').leaderboardTitle, 10)).toBe('Top 10 Recommendations');
    expect(fill(rc('cs').leaderboardTitle, 1)).toBe('Aktuální žebříček top 1');
    expect(fill(rc('cs').leaderboardTitle, 10)).toBe('Aktuální žebříček top 10');
    expect(fill(rc('cs').mobileToggle, 1)).toBe('Parametry & Top 1');
    expect(fill(rc('cs').mobileToggle, 10)).toBe('Parametry & Top 10');
    expect(fill(rc('cs').initialChatRequest, 1)).toContain('(počet: 1)');
    expect(fill(rc('cs').initialChatRequest, 10)).toContain('(počet: 10)');
  });

  it('AC-16: the count step title and hint exist, are non-empty in Czech and English, and no new count summary text was added', () => {
    renderWizard();
    clickContinue(COUNT_STEP);
    expectCountStep();
    const csHeadings = screen.getAllByRole('heading').map((h) => (h.textContent || '').trim()).filter(Boolean);

    const strings = (obj: unknown, out: Array<[string, string]> = [], prefix = ''): Array<[string, string]> => {
      if (typeof obj === 'string') out.push([prefix.replace(/\.$/, ''), obj.trim()]);
      else if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) strings(v, out, `${prefix}${k}.`);
      return out;
    };
    const cs = strings(translations.cs);
    const en = new Map(strings(translations.en));

    // the visible step title comes from translations.cs and has a non-empty, different English twin
    const title = cs.find(([, v]) => v.length > 0 && csHeadings.includes(v) && !QUESTION_TITLES.includes(v) && /počet|produkt/i.test(v));
    expect(title, `a count-step heading from translations.cs (headings: ${csHeadings.join(' | ')})`).toBeDefined();
    const enTitle = en.get(title![0]);
    expect(enTitle && enTitle.length > 0).toBe(true);
    expect(enTitle).not.toBe(title![1]);

    // no new "Number of recommended products: {count}" summary text
    const csSummaries = cs.filter(([, v]) => /Počet doporučených produktů:\s*\{count\}/.test(v));
    const enSummaries = [...en.values()].filter((v) => /Number of recommended products:\s*\{count\}/.test(v));
    expect(csSummaries.length).toBeLessThanOrEqual(1);
    expect(enSummaries.length).toBeLessThanOrEqual(1);
  });

  it('the count step chip is labeled #doporučení in Czech and #recommendations in English instead of a parameter number', () => {
    renderWizard();
    const csChip = screen.getByRole('button', { name: new RegExp(`^Krok ${TOTAL}:`) });
    expect(csChip.textContent?.trim()).toBe('#doporučení');
    cleanup();
    setLocale('en');
    renderWizard();
    const enChip = screen.getByRole('button', { name: new RegExp(`^Step ${TOTAL}:`) });
    expect(enChip.textContent?.trim()).toBe('#recommendations');
  });
});

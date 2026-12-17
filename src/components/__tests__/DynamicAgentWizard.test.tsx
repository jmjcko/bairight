import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { computeAccessibleName, computeAccessibleDescription } from 'dom-accessibility-api';
import { I18nProvider } from '@/lib/i18n/I18nContext';
import { translations } from '@/lib/i18n/translations';
import { DynamicAgentWizard } from '../DynamicAgentWizard';
import { PRESET_ERGO_CHAIR_AGENT, PRESET_COFFEE_AGENT } from '@/lib/agent/universal-agent-schema';

describe('DynamicAgentWizard Unit Test Suite (PRD v1)', () => {
  const mockOnAssessmentCompleted = vi.fn();
  const mockOnBackToLauncher = vi.fn();

  const mockEvaluationResponse = {
    agentId: 'ergo_seating',
    agentName: 'Ergonomické sezení & kancelář',
    category: 'Ergonomics & Spine',
    evaluatedAt: new Date().toISOString(),
    summaryAssessment: 'Detailní analýza ergonomických požadavků dokončena.',
    recommendations: [
      {
        id: 'herman-miller-aeron',
        brand: 'Herman Miller',
        model: 'Aeron Remastered',
        matchScore: 96,
        reasoning: 'Špičková podpora bederní páteře s PostureFit SL.',
        pros: ['Vysoká prodyšnost', 'Dlouhá životnost'],
        cons: ['Vyšší pořizovací cena'],
      },
    ],
    contraindicationsOrCaveats: ['Zkontrolujte maximální nosnost pístu.'],
    providerUsed: 'bAIright Universal Reasoning Engine',
    isLiveAI: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.removeItem('bairight_agent_wizard_states');
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockEvaluationResponse,
    } as Response);
    window.alert = vi.fn();
  });

  it('1. Vykreslí dynamický dotazník z definice agenta s posuvníkem a kroky', () => {
    render(
      <DynamicAgentWizard
        agent={PRESET_ERGO_CHAIR_AGENT}
        onBackToLauncher={mockOnBackToLauncher}
      />
    );

    // Header title matches agent name
    expect(screen.getByText('Ergonomické sezení & kancelář')).toBeInTheDocument();
    expect(screen.getByText(/Dosavadní zkušenosti & Stávající produkt/i)).toBeInTheDocument();

    // Reset button is available
    expect(screen.getByRole('button', { name: /Reset/i })).toBeInTheDocument();

    // Step 1 navigation button
    const nextButton = screen.getByRole('button', { name: /^Pokračovat$/i });
    expect(nextButton).toBeInTheDocument();

    // Advance to step 2 (first question)
    fireEvent.click(nextButton);
    expect(screen.getByText(/Denní doba strávená sezením/i)).toBeInTheDocument();
  });

  it('2. Umožňuje procházet kroky a v posledním kroku zobrazí tlačítko pro dokončení a sestavení agenta', () => {
    render(
      <DynamicAgentWizard
        agent={PRESET_ERGO_CHAIR_AGENT}
        onBackToLauncher={mockOnBackToLauncher}
      />
    );

    // Step through the baseline step, the 4 question steps and onto the recommendation-count step (ticket #2)
    for (let i = 0; i < 5; i++) {
      const nextButton = screen.getByRole('button', { name: /^Pokračovat$/i });
      fireEvent.click(nextButton);
    }

    // On final step
    const generateButton = screen.getByRole('button', { name: /Dokončit a sestavit agenta|Vyhodnotit & Doporučit|Vygenerovat doporučení agenta/i });
    expect(generateButton).toBeInTheDocument();
  });

  it('3. Po odeslání zobrazí textová doporučení dle PRD (Značka, model, reasoning, pros, cons)', async () => {
    render(
      <DynamicAgentWizard
        agent={PRESET_ERGO_CHAIR_AGENT}
        onAssessmentCompleted={mockOnAssessmentCompleted}
      />
    );

    // Navigate to last step (the recommendation-count step added by ticket #2)
    for (let i = 0; i < 5; i++) {
      fireEvent.click(screen.getByRole('button', { name: /^Pokračovat$/i }));
    }

    // Click generate
    const generateButton = screen.getByRole('button', { name: /Dokončit a sestavit agenta|Vyhodnotit & Doporučit|Vygenerovat doporučení agenta/i });
    fireEvent.click(generateButton);

    await waitFor(() => {
      // Verify Phase 2 Revealed Results: Delivers Agent Hub and removes shortlist model cards
      expect(screen.getByText(/Kalibrace dokončena|Agent připraven k použití/i)).toBeInTheDocument();
      expect(screen.getByText(/Stáhnout .agent.md soubor/i)).toBeInTheDocument();
      expect(screen.queryByText(/Okamžitý výstup agenta: Ověřený shortlist modelů/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Herman Miller/i)).not.toBeInTheDocument();
    });
  });

  it('4. Umožňuje uživateli aktivovat pole pro zadání vlastní volby a zapsat specifický požadavek', () => {
    render(
      <DynamicAgentWizard
        agent={PRESET_ERGO_CHAIR_AGENT}
        onBackToLauncher={mockOnBackToLauncher}
      />
    );

    // Přejdeme do kroku 3 (otázka s výběrovými dlaždicemi: krok 1 = baseline, krok 2 = slider, krok 3 = chips)
    fireEvent.click(screen.getByRole('button', { name: /^Pokračovat$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Pokračovat$/i }));

    // Krok 3 obsahuje možnost napsat vlastní odpověď
    const customButton = screen.getByRole('button', { name: /Napsat vlastní možnost/i });
    expect(customButton).toBeInTheDocument();

    // Kliknutí aktivuje vstupní textové pole
    fireEvent.click(customButton);

    // Ověříme, že se otevřel textový input
    const customInput = screen.getByPlaceholderText(/Napište vlastní odpověď/i);
    expect(customInput).toBeInTheDocument();

    // Uživatel zadá svůj specifický požadavek
    fireEvent.change(customInput, { target: { value: 'Bolest mezi lopatkami a horní hrudní páteř' } });
    expect(customInput).toHaveValue('Bolest mezi lopatkami a horní hrudní páteř');
  });

  it('5. Vykreslí Agent Delivery Hub se stažením .agent.md souboru a přepínatelnými návody pro Gemini, ChatGPT a Claude', async () => {
    render(
      <DynamicAgentWizard
        agent={PRESET_ERGO_CHAIR_AGENT}
        onAssessmentCompleted={mockOnAssessmentCompleted}
      />
    );

    // Dokončení wizardu
    for (let i = 0; i < 5; i++) {
      fireEvent.click(screen.getByRole('button', { name: /^Pokračovat$/i }));
    }
    fireEvent.click(screen.getByRole('button', { name: /Dokončit a sestavit agenta|Vyhodnotit & Doporučit|Vygenerovat doporučení agenta/i }));

    await waitFor(() => {
      expect(screen.getByText(/Stáhnout .agent.md soubor/i)).toBeInTheDocument();
    });

    // Rozbalení sekce s návody (collapsible disclosure)
    const guidesToggle = screen.getByRole('button', { name: /Jak si z tohoto souboru vytvořit vlastního agenta|How to create your own agent from this file/i });
    fireEvent.click(guidesToggle);

    // Check tabs for Claude, ChatGPT, Gemini instructions
    expect(screen.getByRole('button', { name: /Google Gemini \(Gems\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ChatGPT \(Custom GPTs\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Claude \(Projects\)/i })).toBeInTheDocument();

    // Default tab is Gemini
    expect(screen.getByText(/Návod pro Google Gemini \(Gem Manager\)/i)).toBeInTheDocument();

    // Switch to ChatGPT tab
    fireEvent.click(screen.getByRole('button', { name: /ChatGPT \(Custom GPTs\)/i }));
    expect(screen.getByText(/Návod pro OpenAI ChatGPT \(Custom GPT\)/i)).toBeInTheDocument();

    // Switch to Claude tab
    fireEvent.click(screen.getByRole('button', { name: /Claude \(Projects\)/i }));
    expect(screen.getByText(/Návod pro Anthropic Claude \(Projects\)/i)).toBeInTheDocument();
  });

  it('6. Zobrazuje klíčovou hodnotu permanentní RAG paměti a odstranění nadbytečného shortlistu a feedback smyčky', async () => {
    render(
      <DynamicAgentWizard
        agent={PRESET_ERGO_CHAIR_AGENT}
        onAssessmentCompleted={mockOnAssessmentCompleted}
      />
    );

    for (let i = 0; i < 5; i++) {
      fireEvent.click(screen.getByRole('button', { name: /^Pokračovat$/i }));
    }
    fireEvent.click(screen.getByRole('button', { name: /Dokončit a sestavit agenta|Vyhodnotit & Doporučit|Vygenerovat doporučení agenta/i }));

    await waitFor(() => {
      expect(screen.getByText(/Klíčová výhoda bAIright architektury/i)).toBeInTheDocument();
    });

    // Check RAG USP content
    expect(screen.getByText(/Agent, který se s každým nákupem učí/i)).toBeInTheDocument();
    expect(screen.getByText(/Běžný chat \(ChatGPT \/ Claude \/ Gemini\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Příklad z praxe: Jak funguje kontinuální paměť agenta/i)).toBeInTheDocument();

    // Check Direct Integration / BYOK banner
    expect(screen.getByText(/Spouštět přímo v bAIright přes vlastní model \/ předplatné/i)).toBeInTheDocument();

    // Confirm that feedback loop and shortlist models are NOT rendered
    expect(screen.queryByText(/Interaktivní zpětná vazba & RAG ladění modelů/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Okamžitý výstup agenta: Ověřený shortlist modelů/i)).not.toBeInTheDocument();
  });

  it('7. Při initialShowResult={true} přejde přímo na výsledky a umožňuje kliknutím na "Upravit wizard" přejít do editace', async () => {
    render(
      <DynamicAgentWizard
        agent={{ ...PRESET_ERGO_CHAIR_AGENT, id: 'test_loading_fresh_agent' }}
        initialShowResult={true}
        onAssessmentCompleted={mockOnAssessmentCompleted}
      />
    );

    // Should auto-evaluate and land on Agent Delivery Hub
    await waitFor(() => {
      expect(screen.getByText(/Kalibrace dokončena|Agent připraven k použití/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/Stáhnout .agent.md soubor/i)).toBeInTheDocument();

    // The "Upravit wizard" button is visible
    const editWizardBtn = screen.getByRole('button', { name: /Upravit wizard/i });
    expect(editWizardBtn).toBeInTheDocument();

    // Clicking "Upravit wizard" switches to the intake wizard (Phase 1)
    fireEvent.click(editWizardBtn);

    expect(screen.getByText(/Dosavadní zkušenosti & Stávající produkt/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Zpět na výsledky/i })).toBeInTheDocument();

    // Clicking "Zpět na výsledky" immediately restores Phase 2
    fireEvent.click(screen.getByRole('button', { name: /Zpět na výsledky/i }));
    expect(screen.getByText(/Kalibrace dokončena|Agent připraven k použití/i)).toBeInTheDocument();
  });

  it('8. Umožňuje wizard kdykoliv zavřít a zahodit neuložený progress přes tlačítko Zavřít v hlavičce i spodní liště', async () => {
    render(
      <DynamicAgentWizard
        agent={PRESET_ERGO_CHAIR_AGENT}
        initialShowResult={true}
        onBackToLauncher={mockOnBackToLauncher}
      />
    );

    // Wait for delivery hub
    await waitFor(() => {
      expect(screen.getByText(/Kalibrace dokončena|Agent připraven k použití/i)).toBeInTheDocument();
    });

    // Enter wizard editing
    fireEvent.click(screen.getByRole('button', { name: /Upravit wizard/i }));
    expect(screen.getByText(/Dosavadní zkušenosti & Stávající produkt/i)).toBeInTheDocument();

    // Verify close buttons exist
    const closeHeaderBtn = screen.getByRole('button', { name: /Zavřít wizard/i });
    const closeBottomBtn = screen.getByRole('button', { name: /Zavřít \/ Zahodit progress/i });

    expect(closeHeaderBtn).toBeInTheDocument();
    expect(closeBottomBtn).toBeInTheDocument();

    // Clicking close in header returns to the finished agent result
    fireEvent.click(closeHeaderBtn);
    expect(screen.getByText(/Kalibrace dokončena|Agent připraven k použití/i)).toBeInTheDocument();

    // Enter editing again and click bottom close
    fireEvent.click(screen.getByRole('button', { name: /Upravit wizard/i }));
    expect(screen.getByText(/Dosavadní zkušenosti & Stávající produkt/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Zavřít \/ Zahodit progress/i }));
    expect(screen.getByText(/Kalibrace dokončena|Agent připraven k použití/i)).toBeInTheDocument();
  });

  it('9. Umožňuje na stránce výsledků přidat vlastní parametr/kritérium (např. cenový limit) a promítnout ho do agenta', async () => {
    render(
      <DynamicAgentWizard
        agent={PRESET_ERGO_CHAIR_AGENT}
        initialShowResult={true}
        onAssessmentCompleted={mockOnAssessmentCompleted}
      />
    );

    // Wait for delivery hub
    await waitFor(() => {
      expect(screen.getByText(/Kritéria výběru a aktivní parametry/i)).toBeInTheDocument();
    });

    // Click Add Parameter
    const addParamBtn = screen.getByRole('button', { name: /\+ Přidat parametr \/ cenový limit/i });
    expect(addParamBtn).toBeInTheDocument();
    fireEvent.click(addParamBtn);

    // Form inputs should now be visible
    expect(screen.getByText(/Přidat nový požadavek nebo omezení/i)).toBeInTheDocument();
    const nameInput = screen.getByPlaceholderText(/např. Cenový strop \/ rozpočet/i);
    const valInput = screen.getByPlaceholderText(/např. do 5 000 Kč včetně DPH/i);

    fireEvent.change(nameInput, { target: { value: 'Cenový limit' } });
    fireEvent.change(valInput, { target: { value: 'Do 6 000 Kč' } });

    // Submit new parameter
    const submitBtn = screen.getByRole('button', { name: /Uložit a přepočítat doporučení/i });
    fireEvent.click(submitBtn);

    // Verify parameter chip appears in the active criteria list
    await waitFor(() => {
      expect(screen.getByText('Cenový limit')).toBeInTheDocument();
      expect(screen.getByText('Do 6 000 Kč')).toBeInTheDocument();
    });

    // Remove parameter
    const removeBtn = screen.getByTitle(/Odebrat tento vlastní parametr/i);
    fireEvent.click(removeBtn);

    await waitFor(() => {
      expect(screen.queryByText('Do 6 000 Kč')).not.toBeInTheDocument();
    });
  });

  it('11. Umožní otevřít chat přímo bez API klíče přes Free Tier a nabízí správu vlastních klíčů v Trezoru', async () => {
    const mockOpenSubscription = vi.fn();
    const mockOpenChat = vi.fn();
    render(
      <DynamicAgentWizard
        agent={PRESET_ERGO_CHAIR_AGENT}
        currentApiKeys={{}}
        onOpenChat={mockOpenChat}
        onOpenSubscriptionModal={mockOpenSubscription}
      />
    );

    // Step through the steps to reach results
    for (let i = 0; i < 5; i++) {
      fireEvent.click(screen.getByRole('button', { name: /^Pokračovat$/i }));
    }

    const generateBtn = screen.getByRole('button', { name: /Dokončit a sestavit agenta|Vyhodnotit & Doporučit|Vygenerovat doporučení agenta/i });
    fireEvent.click(generateBtn);

    // Wait for delivery hub
    await waitFor(() => {
      expect(screen.getByText(/Spustit chat přímo v bAIright/i)).toBeInTheDocument();
      expect(screen.getByText(/Zkopírovat prompt do schránky/i)).toBeInTheDocument();
    });

    // Chat is unblocked and directly accessible via Open Chat button
    const chatBtn = screen.getByRole('button', { name: /Otevřít chat s agentem/i });
    fireEvent.click(chatBtn);
    expect(mockOpenChat).toHaveBeenCalledTimes(1);

    // Power users can configure custom BYOK key via vault modal
    const vaultBtn = screen.getByRole('button', { name: /Vlastní BYOK klíč/i });
    fireEvent.click(vaultBtn);
    expect(mockOpenSubscription).toHaveBeenCalledTimes(1);
  });

  it('12. Loading obrazovka a dotazník mají kontrastní třídy chránící před bílým textem na bílém podkladu', async () => {
    // 1. Ověření loading obrazovky (fetch pending)
    global.fetch = vi.fn().mockImplementation(() => new Promise(() => {}));
    const { unmount } = render(
      <DynamicAgentWizard
        agent={{ ...PRESET_ERGO_CHAIR_AGENT, id: 'test_fresh_loading_screen_agent' }}
        initialShowResult={true}
      />
    );

    const loadingTitle = screen.getByRole('heading', { level: 2, name: /Ergonomické sezení & kancelář/i });
    expect(loadingTitle).toBeInTheDocument();
    expect(loadingTitle.className).toContain('dark:text-white');
    expect(loadingTitle.className).toContain('text-slate-900');

    unmount();

    // 2. Ověření dotazníku (krok 1 & záhlaví)
    render(
      <DynamicAgentWizard
        agent={PRESET_ERGO_CHAIR_AGENT}
        initialShowResult={false}
      />
    );

    const wizardTitle = screen.getByRole('heading', { level: 1 });
    expect(wizardTitle).toBeInTheDocument();
    expect(wizardTitle.className).toContain('dark:text-white');
    expect(wizardTitle.className).toContain('text-slate-900');

    const baselineHeading = screen.getByRole('heading', { level: 3 });
    expect(baselineHeading).toBeInTheDocument();
    expect(baselineHeading.className).toContain('dark:text-white');
    expect(baselineHeading.className).toContain('text-slate-900');
  });
  it("13. Krok s možnostmi správně odděluje volbu 'Nemám vyhraněnou preferenci' od navigačního tlačítka 'Přeskočit krok'", () => {
    render(
      <DynamicAgentWizard
        agent={PRESET_COFFEE_AGENT}
        initialShowResult={false}
      />
    );

    // Krok 0 (Baseline) -> Přejít na Krok 1 (otázka s možnostmi)
    const continueBtn = screen.getByRole("button", { name: /^Pokračovat$/i });
    fireEvent.click(continueBtn);

    // 1. Ověření tlačítka volby "Nemám vyhraněnou preferenci (otevřený výběr)"
    const noPrefBtn = screen.getByRole("button", { name: /Nemám vyhraněnou preferenci/i });
    expect(noPrefBtn).toBeInTheDocument();
    expect(noPrefBtn).toHaveTextContent(/Nechat výběr otevřený/i);

    // Kliknutí na volbu bez preference
    fireEvent.click(noPrefBtn);
    expect(noPrefBtn).toHaveTextContent("✓");

    // 2. Ověření tlačítka pro vlastní volbu "Napsat vlastní možnost"
    const customBtn = screen.getByRole("button", { name: /Napsat vlastní možnost/i });
    expect(customBtn).toBeInTheDocument();

    // 3. Ověření navigačního tlačítka "Přeskočit krok" v dolní liště
    const skipStepBtn = screen.getByRole("button", { name: /^Přeskočit krok$/i });
    expect(skipStepBtn).toBeInTheDocument();

    // Kliknutí na "Přeskočit krok" posune na další krok (Krok 2)
    fireEvent.click(skipStepBtn);
    expect(screen.getByText(/Krok 3 z/i)).toBeInTheDocument();
  });
});

// ===========================================================================
// Ticket #1 — recommendation count selector (originally 3, 4 or 5 under the last question step).
// Ticket #2 moved it to its own last wizard step (index N + 1) and widened the range to 1–10;
// the Ticket #1 tests below were adapted to that layout.
// ===========================================================================
describe('Ticket #1: recommendation count selector on the last wizard step', () => {
  const QUESTION_STEPS = 4; // N — question steps of PRESET_ERGO_CHAIR_AGENT
  const LAST_STEP_INDEX = QUESTION_STEPS + 1; // the recommendation-count step (ticket #2)
  const TOTAL_STEPS = QUESTION_STEPS + 2;
  const ALL_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const evalResponse = {
    agentId: 'ergo_seating',
    agentName: 'Ergo',
    category: 'Ergonomics',
    evaluatedAt: new Date().toISOString(),
    summaryAssessment: 'ok',
    recommendations: [],
    contraindicationsOrCaveats: [],
    providerUsed: 'stub',
    isLiveAI: false,
  };

  const setLocale = (loc: 'cs' | 'en') => {
    localStorage.setItem('bairight_locale', loc);
    document.cookie = `bairight_locale=${loc}; path=/`;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    setLocale('cs');
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => evalResponse } as Response);
    window.alert = vi.fn();
  });

  const renderWizard = (props: Record<string, any> = {}, loc: 'cs' | 'en' = 'cs') => {
    setLocale(loc);
    return render(
      <I18nProvider>
        <DynamicAgentWizard agent={PRESET_ERGO_CHAIR_AGENT} {...props} />
      </I18nProvider>
    );
  };

  const clickContinue = (loc: 'cs' | 'en' = 'cs', times = 1) => {
    const re = loc === 'en' ? /^Continue$/i : /^Pokračovat$/i;
    for (let i = 0; i < times; i++) {
      fireEvent.click(screen.getByRole('button', { name: re }));
    }
  };

  const goToLastStep = (loc: 'cs' | 'en' = 'cs') => clickContinue(loc, LAST_STEP_INDEX);

  /** Radios of the count selector, keyed by their value (1–10). */
  const getCountRadios = () => {
    const radios = screen.queryAllByRole('radio');
    const byValue: Record<number, HTMLElement> = {};
    for (const r of radios) {
      const name = computeAccessibleName(r).trim();
      const m = name.match(/^(10|[1-9])\b/) || (r.getAttribute('value') || '').match(/^(10|[1-9])$/);
      if (m) byValue[Number(m[1])] = r;
    }
    return byValue;
  };

  const getCountGroup = (): HTMLElement => {
    const radios = getCountRadios();
    expect(radios[3], 'radio for 3 on the last step').toBeDefined();
    const group = radios[3].closest('fieldset, [role="radiogroup"], [role="group"]') as HTMLElement | null;
    expect(group, 'selector is wrapped in a fieldset / radiogroup').not.toBeNull();
    return group!;
  };

  const getGroupLabel = (group: HTMLElement): string => {
    if (group.tagName === 'FIELDSET') {
      const legend = group.querySelector('legend');
      if (legend && legend.textContent?.trim()) return legend.textContent.trim();
    }
    return computeAccessibleName(group).trim();
  };

  const getGroupHint = (group: HTMLElement, radios: Record<number, HTMLElement>): string => {
    const described = computeAccessibleDescription(group).trim() || computeAccessibleDescription(radios[3]).trim();
    if (described) return described;
    const p = group.querySelector('p');
    return p?.textContent?.trim() || '';
  };

  const collectStrings = (obj: unknown, out: string[] = []): string[] => {
    if (typeof obj === 'string') out.push(obj.trim());
    else if (obj && typeof obj === 'object') for (const v of Object.values(obj)) collectStrings(v, out);
    return out;
  };

  /** Dotted key path of the first translation string equal to `text`, or null. */
  const findKeyPath = (obj: any, text: string, prefix = ''): string | null => {
    if (typeof obj === 'string') return obj.trim() === text ? prefix.replace(/\.$/, '') : null;
    if (obj && typeof obj === 'object') {
      for (const [k, v] of Object.entries(obj)) {
        const hit = findKeyPath(v, text, `${prefix}${k}.`);
        if (hit) return hit;
      }
    }
    return null;
  };

  const getByPath = (obj: any, path: string): unknown =>
    path.split('.').reduce((acc: any, k) => (acc == null ? acc : acc[k]), obj);

  const SUMMARY_RE_CS = /Počet doporučených produktů:\s*\d+/;
  const SUMMARY_RE_EN = /Number of recommended products:\s*\d+/;

  it('AC-1: the last step shows a 1–10 selector with 3 preselected, a label and a one-line hint, no icons or emojis', () => {
    renderWizard();
    goToLastStep();

    const radios = getCountRadios();
    expect(Object.keys(radios).map(Number).sort((a, b) => a - b)).toEqual(ALL_COUNTS);
    expect(radios[3]).toBeChecked();
    for (const n of ALL_COUNTS.filter((x) => x !== 3)) expect(radios[n]).not.toBeChecked();

    const group = getCountGroup();
    expect(getGroupLabel(group).length).toBeGreaterThan(0);
    const hint = getGroupHint(group, radios);
    expect(hint.length).toBeGreaterThan(0);
    expect(hint).not.toContain('\n');

    expect(group.querySelector('svg, img')).toBeNull();
    expect(group.textContent || '').not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('AC-1: the selector is not shown on earlier steps', () => {
    renderWizard();
    fireEvent.click(screen.getByRole('button', { name: /^Pokračovat$/i }));
    expect(Object.keys(getCountRadios())).toHaveLength(0);
  });

  it('AC-2: choosing 5 is reflected as the selected value on the count step (no separate summary line, ticket #2 FR-4)', () => {
    renderWizard();
    goToLastStep();
    fireEvent.click(getCountRadios()[5]);
    expect(getCountRadios()[5]).toBeChecked();
    expect(getCountRadios()[3]).not.toBeChecked();
    expect(document.body.textContent || '').not.toMatch(SUMMARY_RE_CS);
  });

  it('AC-3: the chosen 4 is kept after going back and changing an answer', () => {
    renderWizard();
    goToLastStep();
    fireEvent.click(getCountRadios()[4]);
    expect(getCountRadios()[4]).toBeChecked();

    // Go back to the body-height step (two steps back) and change the slider answer there
    fireEvent.click(screen.getByRole('button', { name: /Předchozí krok/i }));
    fireEvent.click(screen.getByRole('button', { name: /Předchozí krok/i }));
    const slider = screen.getAllByRole('slider')[0];
    fireEvent.change(slider, { target: { value: '175' } });
    clickContinue('cs', 2);

    const radios = getCountRadios();
    expect(radios[4]).toBeChecked();
    expect(radios[3]).not.toBeChecked();
  });

  it('AC-3: the chosen count is sent with the answers when the wizard is submitted', async () => {
    renderWizard();
    goToLastStep();
    fireEvent.click(getCountRadios()[4]);
    fireEvent.click(screen.getByRole('button', { name: /Vygenerovat doporučení agenta/i }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]).includes('evaluate-universal-agent'));
    const body = JSON.parse(call[1].body);
    expect(body.answers.recommendationCount).toBe(4);
  });

  it('AC-4: a brand new wizard starts at 3, even if another agent saved a different count', () => {
    localStorage.setItem('bairight_agent_wizard_states', JSON.stringify({
      some_other_agent: { answers: { recommendationCount: 5 }, currentStepIndex: 2, isCompleted: false },
    }));
    renderWizard();
    goToLastStep();
    expect(getCountRadios()[3]).toBeChecked();
  });

  it('AC-4: a restored session without a count uses 3', async () => {
    localStorage.setItem('bairight_agent_wizard_states', JSON.stringify({
      ergo_seating: {
        answers: { daily_hours: 9, spine_pain_areas: ['lumbar_pain'], body_height_cm: 182, chair_budget: ['mid_tier'] },
        currentStepIndex: LAST_STEP_INDEX,
        isCompleted: false,
      },
    }));
    renderWizard({ initialStepIndex: LAST_STEP_INDEX });
    expect(getCountRadios()[3]).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: /Vygenerovat doporučení agenta/i }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    const call = (global.fetch as any).mock.calls.find((c: any[]) => String(c[0]).includes('evaluate-universal-agent'));
    expect(JSON.parse(call[1].body).answers.recommendationCount).toBe(3);
  });

  it('AC-4: saved answers without a count (initialSavedAnswers) use 3; an invalid saved value also uses 3', () => {
    renderWizard({
      initialSavedAnswers: { daily_hours: 9, chair_budget: ['mid_tier'] },
      initialStepIndex: LAST_STEP_INDEX,
    });
    expect(getCountRadios()[3]).toBeChecked();
    cleanup();

    renderWizard({
      initialSavedAnswers: { daily_hours: 9, chair_budget: ['mid_tier'], recommendationCount: 11 },
      initialStepIndex: LAST_STEP_INDEX,
    });
    expect(getCountRadios()[3]).toBeChecked();
  });

  it('AC-4: a saved count is restored together with the other answers', () => {
    localStorage.setItem('bairight_agent_wizard_states', JSON.stringify({
      ergo_seating: {
        answers: { daily_hours: 9, chair_budget: ['mid_tier'], recommendationCount: 5 },
        currentStepIndex: LAST_STEP_INDEX,
        isCompleted: false,
      },
    }));
    renderWizard({ initialStepIndex: LAST_STEP_INDEX });
    expect(getCountRadios()[5]).toBeChecked();
  });

  it('AC-4: the chosen count is saved with the wizard answers in localStorage', () => {
    renderWizard();
    goToLastStep();
    fireEvent.click(getCountRadios()[5]);
    const stored = JSON.parse(localStorage.getItem('bairight_agent_wizard_states') || '{}');
    expect(stored.ergo_seating?.answers?.recommendationCount).toBe(5);
  });

  it('AC-12: label and hint come from the translation file and exist in Czech and English', () => {
    renderWizard({}, 'cs');
    goToLastStep('cs');
    let group = getCountGroup();
    const csLabel = getGroupLabel(group);
    const csHint = getGroupHint(group, getCountRadios());
    cleanup();
    localStorage.removeItem('bairight_agent_wizard_states');

    renderWizard({}, 'en');
    goToLastStep('en');
    group = getCountGroup();
    const enLabel = getGroupLabel(group);
    const enHint = getGroupHint(group, getCountRadios());

    const csStrings = new Set(collectStrings(translations.cs));
    const enStrings = new Set(collectStrings(translations.en));
    expect(csStrings.has(csLabel), `cs label "${csLabel}" in translations.cs`).toBe(true);
    expect(enStrings.has(enLabel), `en label "${enLabel}" in translations.en`).toBe(true);
    expect(csStrings.has(csHint), `cs hint "${csHint}" in translations.cs`).toBe(true);
    expect(enStrings.has(enHint), `en hint "${enHint}" in translations.en`).toBe(true);
    expect(csLabel).not.toBe(enLabel);
    expect(csHint).not.toBe(enHint);
    setLocale('cs');
  });

  it('AC-12: the translation file keeps full cs/en key parity', () => {
    const keyPaths = (obj: any, prefix = ''): string[] =>
      Object.entries(obj).flatMap(([k, v]) =>
        v && typeof v === 'object' && !Array.isArray(v) ? keyPaths(v, `${prefix}${k}.`) : [`${prefix}${k}`]
      );
    expect(keyPaths(translations.cs).sort()).toEqual(keyPaths(translations.en).sort());
  });

  it('AC-13: every value can be focused and selected with the keyboard, with an accessible name and a selected state', () => {
    renderWizard();
    goToLastStep();
    const group = getCountGroup();
    expect(getGroupLabel(group).length).toBeGreaterThan(0);

    const nativeNames = new Set<string>();
    for (const n of ALL_COUNTS) {
      const radio = getCountRadios()[n];
      expect(radio, `radio for ${n}`).toBeDefined();
      expect(computeAccessibleName(radio).trim().length).toBeGreaterThan(0);
      expect(radio).not.toBeDisabled();
      radio.focus();
      expect(document.activeElement).toBe(radio);

      if (radio instanceof HTMLInputElement && radio.type === 'radio') {
        nativeNames.add(radio.name);
        // Space on a focused native radio activates it (dispatched as click in browsers)
        fireEvent.keyDown(radio, { key: ' ', code: 'Space' });
        fireEvent.keyUp(radio, { key: ' ', code: 'Space' });
        fireEvent.click(radio);
      } else {
        fireEvent.keyDown(radio, { key: ' ', code: 'Space' });
      }
      const fresh = getCountRadios();
      expect(fresh[n]).toBeChecked();
      for (const other of ALL_COUNTS.filter((x) => x !== n)) {
        expect(fresh[other]).not.toBeChecked();
      }
    }
    // Native radios must share one group name so arrow keys move between them
    if (nativeNames.size > 0) expect(nativeNames.size).toBe(1);
  });

  it('AC-13: custom radios support arrow-key navigation inside the group', () => {
    renderWizard();
    goToLastStep();
    const radios = getCountRadios();
    expect(radios[3], 'radio for 3 on the last step').toBeDefined();
    if (radios[3] instanceof HTMLInputElement) {
      // Native radio inputs get arrow-key behaviour from the browser; the shared name is checked above.
      expect(radios[3].type).toBe('radio');
      return;
    }
    radios[3].focus();
    fireEvent.keyDown(radios[3], { key: 'ArrowRight' });
    expect(getCountRadios()[4]).toBeChecked();
    fireEvent.keyDown(getCountRadios()[4], { key: 'ArrowRight' });
    expect(getCountRadios()[5]).toBeChecked();
  });

  it('AC-14: submitting with a count makes one evaluation call and adds only the count to the saved answers', async () => {
    renderWizard();
    goToLastStep();
    fireEvent.click(getCountRadios()[5]);
    fireEvent.click(screen.getByRole('button', { name: /Vygenerovat doporučení agenta/i }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const evalCalls = (global.fetch as any).mock.calls.filter((c: any[]) => String(c[0]).includes('/api/agent/'));
    expect(evalCalls).toHaveLength(1);
    const body = JSON.parse(evalCalls[0][1].body);
    expect(body.answers.recommendationCount).toBe(5);

    const questionIds = new Set(PRESET_ERGO_CHAIR_AGENT.questions.map((q) => q.id));
    const allowedExtra = new Set(['recommendationCount', 'baselineModel', 'baselineLikes', 'baselineDislikes', 'customParameters']);
    const extraKeys = Object.keys(body.answers).filter((k) => !questionIds.has(k));
    for (const k of extraKeys) expect(allowedExtra.has(k), `unexpected stored answer key ${k}`).toBe(true);
    expect(typeof body.answers.recommendationCount).toBe('number');
  });

  // =========================================================================
  // Ticket #2 — the recommendation count (1–10) is its own last wizard step
  // =========================================================================
  describe('Ticket #2: recommendation count (1–10) as a separate last wizard step', () => {
    const SUBMIT_RE = /Vygenerovat doporučení agenta/i;
    const QUESTION_TITLES = [
      'Denní doba strávená sezením',
      'Bolestivá místa a potíže zad',
      'Tělesná výška uživatele',
      'Rozpočet na kancelářskou židli',
    ];

    const expectOnCountStep = () => {
      expect(screen.getAllByText(new RegExp(`Krok ${TOTAL_STEPS} z ${TOTAL_STEPS}\\b`)).length).toBeGreaterThan(0);
      expect(Object.keys(getCountRadios()).map(Number).sort((a, b) => a - b)).toEqual(ALL_COUNTS);
      for (const title of QUESTION_TITLES) expect(screen.queryByText(new RegExp(title))).toBeNull();
    };

    const expectNoCountUi = () => {
      expect(Object.keys(getCountRadios()), 'no count radios on this step').toHaveLength(0);
      const text = document.body.textContent || '';
      expect(text).not.toMatch(SUMMARY_RE_CS);
      expect(text).not.toMatch(SUMMARY_RE_EN);
    };

    it('AC-1: walking the wizard goes baseline (index 0), the N question steps, then the count step at index N + 1 — N + 2 steps in total', () => {
      renderWizard();

      // index 0 — baseline experience; the step counter already counts the new step
      expect(screen.getByText(/Dosavadní zkušenosti & Stávající produkt/i)).toBeInTheDocument();
      expect(screen.getAllByText(new RegExp(`Krok 1 z ${TOTAL_STEPS}\\b`)).length).toBeGreaterThan(0);
      expectNoCountUi();

      // indexes 1..N — unchanged question steps in the same order
      QUESTION_TITLES.forEach((title, i) => {
        clickContinue();
        expect(screen.getByText(new RegExp(title))).toBeInTheDocument();
        expect(screen.getAllByText(new RegExp(`Krok ${i + 2} z ${TOTAL_STEPS}\\b`)).length).toBeGreaterThan(0);
        for (const other of QUESTION_TITLES.filter((t) => t !== title)) {
          expect(screen.queryByText(new RegExp(other))).toBeNull();
        }
      });

      // index N + 1 — the new count step
      clickContinue();
      expectOnCountStep();

      // the step chips include the new step: N + 2 of them
      const chips = screen.getAllByRole('button').filter((b) => /^Krok \d+(?::|$)/.test(b.getAttribute('aria-label') || ''));
      expect(chips).toHaveLength(TOTAL_STEPS);

      // the agent's own questions are untouched (the step is added by the client only)
      expect(PRESET_ERGO_CHAIR_AGENT.questions).toHaveLength(QUESTION_STEPS);
    });

    it('AC-2: the last question step shows the continue button and no submit button', () => {
      renderWizard();
      clickContinue('cs', QUESTION_STEPS);
      expect(screen.getByText(/Rozpočet na kancelářskou židli/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Pokračovat$/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: SUBMIT_RE })).toBeNull();
    });

    it('AC-2: the count step shows the submit button, progress N + 2 of N + 2 and the values 1 to 10', () => {
      renderWizard();
      goToLastStep();
      expectOnCountStep();
      expect(screen.getByRole('button', { name: SUBMIT_RE })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Pokračovat$/i })).toBeNull();
      expect(screen.getAllByText(/100\s?% dokončeno/).length).toBeGreaterThan(0);
    });

    it('AC-2: the count step shows the submit button and N + 2 of N + 2 in English too', () => {
      renderWizard({}, 'en');
      goToLastStep('en');
      expect(screen.getAllByText(new RegExp(`Step ${TOTAL_STEPS} of ${TOTAL_STEPS}\\b`)).length).toBeGreaterThan(0);
      expect(Object.keys(getCountRadios()).map(Number).sort((a, b) => a - b)).toEqual(ALL_COUNTS);
      expect(screen.getByRole('button', { name: /Generate Agent Recommendations/i })).toBeInTheDocument();
      setLocale('cs');
    });

    it('AC-5: a non-default value chosen on the count step is kept after going back and forward, and can be changed', () => {
      renderWizard();
      goToLastStep();
      fireEvent.click(getCountRadios()[7]);
      expect(getCountRadios()[7]).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: /Předchozí krok/i }));
      expect(screen.getByText(/Rozpočet na kancelářskou židli/)).toBeInTheDocument();
      expectNoCountUi();

      clickContinue();
      expectOnCountStep();
      expect(getCountRadios()[7]).toBeChecked();
      expect(getCountRadios()[3]).not.toBeChecked();

      fireEvent.click(getCountRadios()[2]);
      expect(getCountRadios()[2]).toBeChecked();
      expect(getCountRadios()[7]).not.toBeChecked();
    });

    it('AC-4: the first time the count step is shown, 3 is preselected', () => {
      renderWizard();
      goToLastStep();
      expectOnCountStep();
      const radios = getCountRadios();
      expect(radios[3]).toBeChecked();
      for (const n of ALL_COUNTS.filter((x) => x !== 3)) expect(radios[n]).not.toBeChecked();
    });

    it('AC-3: no count selector and no count summary line under the baseline step or the last question step', () => {
      renderWizard();
      expectNoCountUi();
      clickContinue('cs', QUESTION_STEPS);
      expect(screen.getByText(/Rozpočet na kancelářskou židli/)).toBeInTheDocument();
      expectNoCountUi();
      // header text format is unchanged
      expect(screen.getAllByText(new RegExp(`Krok ${QUESTION_STEPS + 1} z ${TOTAL_STEPS} • \\d+ % dokončeno`)).length).toBeGreaterThan(0);
    });

    it('AC-3: the count step itself shows no summary line with the count', () => {
      renderWizard();
      goToLastStep();
      expectOnCountStep();
      fireEvent.click(getCountRadios()[8]);
      const text = document.body.textContent || '';
      expect(text).not.toMatch(SUMMARY_RE_CS);
      expect(text).not.toContain(translations.cs.recommendationCount.summary.replace('{count}', '8'));
    });

    it('AC-3: the result-page and header texts that mention the count are unchanged', () => {
      expect(translations.cs.recommendationCount.leaderboardTitle).toBe('Aktuální žebříček top {count}');
      expect(translations.cs.recommendationCount.mobileToggle).toBe('Parametry & Top {count}');
      expect(translations.cs.recommendationCount.initialChatRequest).toBe(
        'Na základě zadaných parametrů z průvodce mi prosím doporuč konkrétní produkty (počet: {count}).'
      );
      expect(translations.en.recommendationCount.leaderboardTitle).toBe('Top {count} Recommendations');
      expect(translations.en.recommendationCount.mobileToggle).toBe('Parameters & Top {count}');
      expect(translations.en.recommendationCount.initialChatRequest).toBe(
        'Please recommend your top {count} specific product choices based on my parameters from the wizard.'
      );
    });

    for (const saved of [1, 2, 6, 9, 10, 3, 4, 5]) {
      it(`AC-8: a saved count ${saved} is restored on the count step when the wizard is reopened`, () => {
        localStorage.setItem('bairight_agent_wizard_states', JSON.stringify({
          ergo_seating: {
            answers: { daily_hours: 9, chair_budget: ['mid_tier'], recommendationCount: saved },
            currentStepIndex: LAST_STEP_INDEX,
            isCompleted: false,
          },
        }));
        renderWizard({ initialStepIndex: LAST_STEP_INDEX });
        expectOnCountStep();
        const radios = getCountRadios();
        expect(radios[saved]).toBeChecked();
        for (const n of ALL_COUNTS.filter((x) => x !== saved)) expect(radios[n]).not.toBeChecked();
      });
    }

    it('AC-8: saved answers passed as initialSavedAnswers restore 1 and 10', () => {
      for (const saved of [1, 10]) {
        renderWizard({
          initialSavedAnswers: { daily_hours: 9, chair_budget: ['mid_tier'], recommendationCount: saved },
          initialStepIndex: LAST_STEP_INDEX,
        });
        expect(getCountRadios()[saved], `radio for ${saved}`).toBeDefined();
        expect(getCountRadios()[saved]).toBeChecked();
        cleanup();
      }
    });

    for (const bad of [undefined, 0, 11, 2.5, -1, 'ten']) {
      it(`AC-8: a saved state with count ${String(bad)} opens with 3`, () => {
        const answers: Record<string, any> = { daily_hours: 9, chair_budget: ['mid_tier'] };
        if (bad !== undefined) answers.recommendationCount = bad;
        localStorage.setItem('bairight_agent_wizard_states', JSON.stringify({
          ergo_seating: { answers, currentStepIndex: LAST_STEP_INDEX, isCompleted: false },
        }));
        renderWizard({ initialStepIndex: LAST_STEP_INDEX });
        expectOnCountStep();
        expect(getCountRadios()[3]).toBeChecked();
      });
    }

    it('AC-8: a count of 10 chosen on the count step is saved with the answers', () => {
      renderWizard();
      goToLastStep();
      expect(getCountRadios()[10], 'radio for 10').toBeDefined();
      fireEvent.click(getCountRadios()[10]);
      const stored = JSON.parse(localStorage.getItem('bairight_agent_wizard_states') || '{}');
      expect(stored.ergo_seating?.answers?.recommendationCount).toBe(10);
    });

    it('AC-10: a saved completed wizard with the old last index (number of question steps) opens the results, not the count step', async () => {
      const savedResult = {
        ...evalResponse,
        summaryAssessment: 'Saved completed result',
        recommendations: [
          { id: 'r1', brand: 'Herman Miller', model: 'Aeron', matchScore: 95, reasoning: 'fits', pros: ['a'], cons: ['b'] },
        ],
      };
      localStorage.setItem('bairight_agent_wizard_states', JSON.stringify({
        ergo_seating: {
          answers: { daily_hours: 9, chair_budget: ['mid_tier'], recommendationCount: 4 },
          result: savedResult,
          isCompleted: true,
          currentStepIndex: QUESTION_STEPS,
        },
      }));
      renderWizard({ initialShowResult: true, initialStepIndex: QUESTION_STEPS });
      await waitFor(() => {
        expect(screen.getByText(/Kalibrace dokončena|Agent připraven k použití/i)).toBeInTheDocument();
      });
      expect(Object.keys(getCountRadios())).toHaveLength(0);
      expect(screen.queryByRole('button', { name: SUBMIT_RE })).toBeNull();
    });

    it('AC-10: a completed wizard saved with the new last index also opens the results', async () => {
      const savedResult = { ...evalResponse, recommendations: [{ id: 'r1', brand: 'B', model: 'M', matchScore: 90, reasoning: 'x', pros: [], cons: [] }] };
      renderWizard({
        initialShowResult: true,
        initialSavedResult: savedResult,
        initialSavedAnswers: { daily_hours: 9, recommendationCount: 10 },
        initialStepIndex: LAST_STEP_INDEX,
      });
      await waitFor(() => {
        expect(screen.getByText(/Kalibrace dokončena|Agent připraven k použití/i)).toBeInTheDocument();
      });
      expect(Object.keys(getCountRadios())).toHaveLength(0);
    });

    it('AC-9: a saved in-progress step inside the range reopens on that same step', () => {
      localStorage.setItem('bairight_agent_wizard_states', JSON.stringify({
        ergo_seating: { answers: { daily_hours: 9 }, currentStepIndex: 2, isCompleted: false },
      }));
      renderWizard({ initialStepIndex: 2 });
      expect(screen.getByText(/Bolestivá místa a potíže zad/)).toBeInTheDocument();
      expect(screen.getAllByText(new RegExp(`Krok 3 z ${TOTAL_STEPS}\\b`)).length).toBeGreaterThan(0);
      expectNoCountUi();
    });

    it('AC-9: a saved in-progress step at the old last index (N) stays on the last question step — the count step is not forced', () => {
      renderWizard({ initialStepIndex: QUESTION_STEPS });
      expect(screen.getByText(/Rozpočet na kancelářskou židli/)).toBeInTheDocument();
      expectNoCountUi();
      expect(screen.getByRole('button', { name: /^Pokračovat$/i })).toBeInTheDocument();
    });

    it('AC-8: a saved in-progress step at N + 1 reopens on the count step', () => {
      renderWizard({ initialStepIndex: LAST_STEP_INDEX });
      expectOnCountStep();
      expect(screen.getByRole('button', { name: SUBMIT_RE })).toBeInTheDocument();
    });

    for (const outOfRange of [LAST_STEP_INDEX + 1, 99]) {
      it(`AC-9: a saved in-progress step index ${outOfRange} (> N + 1) is clamped to the last valid step`, () => {
        localStorage.setItem('bairight_agent_wizard_states', JSON.stringify({
          ergo_seating: { answers: { daily_hours: 9, recommendationCount: 6 }, currentStepIndex: outOfRange, isCompleted: false },
        }));
        renderWizard({ initialStepIndex: outOfRange });
        expectOnCountStep();
        expect(getCountRadios()[6]).toBeChecked();
        expect(screen.getByRole('button', { name: SUBMIT_RE })).toBeInTheDocument();
      });
    }

    it('AC-9: a negative saved step index is clamped to the baseline step (index 0)', () => {
      renderWizard({ initialStepIndex: -3 });
      expect(screen.getByText(/Dosavadní zkušenosti & Stávající produkt/i)).toBeInTheDocument();
      expect(screen.getAllByText(new RegExp(`Krok 1 z ${TOTAL_STEPS}\\b`)).length).toBeGreaterThan(0);
    });

    it('AC-17: the count options form a labelled radiogroup with a single tab stop', () => {
      renderWizard();
      goToLastStep();
      const radios = getCountRadios();
      expect(Object.keys(radios).map(Number).sort((a, b) => a - b)).toEqual(ALL_COUNTS);

      const group = radios[3].closest('[role="radiogroup"]') as HTMLElement | null;
      expect(group, 'options are wrapped in role="radiogroup"').not.toBeNull();
      expect(computeAccessibleName(group!).trim().length, 'radiogroup has an accessible label').toBeGreaterThan(0);
      for (const n of ALL_COUNTS) {
        expect(group!.contains(radios[n]), `radio ${n} is inside the radiogroup`).toBe(true);
        expect(computeAccessibleName(radios[n]).trim()).toMatch(new RegExp(`^${n}\\b`));
        expect(radios[n]).not.toBeDisabled();
      }

      const all = ALL_COUNTS.map((n) => radios[n]);
      const native = all.every((r) => r instanceof HTMLInputElement && r.type === 'radio');
      if (native) {
        // native radios sharing one name give a single tab stop
        expect(new Set(all.map((r) => (r as HTMLInputElement).name)).size).toBe(1);
        expect(all.filter((r) => r.getAttribute('tabindex') !== null && r.getAttribute('tabindex') !== '-1')).toHaveLength(0);
      } else {
        // roving tabindex: exactly one tab stop — the checked radio
        const tabStops = all.filter((r) => r.tabIndex >= 0);
        expect(tabStops).toHaveLength(1);
        expect(tabStops[0]).toBe(radios[3]);
      }
    });

    it('AC-17: arrow keys / keyboard activation change the chosen value', () => {
      renderWizard();
      goToLastStep();
      const radios = getCountRadios();
      expect(radios[3], 'radio for 3 on the count step').toBeDefined();
      expect(radios[3].closest('[role="radiogroup"]'), 'inside a radiogroup').not.toBeNull();
      radios[3].focus();
      expect(document.activeElement).toBe(radios[3]);

      if (radios[3] instanceof HTMLInputElement) {
        // jsdom does not move native radios on arrow keys; the browser selects the next radio and fires a click.
        fireEvent.keyDown(radios[3], { key: 'ArrowRight' });
        getCountRadios()[4].focus();
        fireEvent.click(getCountRadios()[4]);
        expect(getCountRadios()[4]).toBeChecked();
        fireEvent.keyDown(getCountRadios()[4], { key: 'ArrowLeft' });
        getCountRadios()[3].focus();
        fireEvent.click(getCountRadios()[3]);
        expect(getCountRadios()[3]).toBeChecked();
        // Space on the focused radio keeps / confirms it
        fireEvent.keyDown(getCountRadios()[3], { key: ' ', code: 'Space' });
        fireEvent.keyUp(getCountRadios()[3], { key: ' ', code: 'Space' });
        expect(getCountRadios()[3]).toBeChecked();
      } else {
        fireEvent.keyDown(radios[3], { key: 'ArrowRight' });
        expect(getCountRadios()[4]).toBeChecked();
        fireEvent.keyDown(getCountRadios()[4], { key: 'ArrowLeft' });
        expect(getCountRadios()[3]).toBeChecked();
        fireEvent.keyDown(getCountRadios()[3], { key: ' ', code: 'Space' });
        expect(getCountRadios()[3]).toBeChecked();
      }
    });

    it('AC-18: the ten options wrap instead of scrolling horizontally', () => {
      renderWizard();
      goToLastStep();
      const radios = getCountRadios();
      expect(radios[1], 'radio for 1').toBeDefined();
      expect(radios[10], 'radio for 10').toBeDefined();
      // the nearest common container of all options must allow wrapping
      let container: HTMLElement | null = radios[1].parentElement;
      while (container && !ALL_COUNTS.every((n) => container!.contains(radios[n]))) container = container.parentElement;
      expect(container).not.toBeNull();
      const cls = container!.className || '';
      expect(cls).toMatch(/\b(?:flex-wrap|grid)\b/);
      expect(cls).not.toMatch(/\boverflow-x-(?:auto|scroll)\b/);
    });

    it('AC-16: the count step shows its own title and hint from the translation file, in Czech and English with matching keys', () => {
      const readStep = () => {
        const radios = getCountRadios();
        expect(radios[10], 'count step with values up to 10 is shown').toBeDefined();
        const group = (radios[3].closest('[role="radiogroup"]') || radios[3].closest('fieldset')) as HTMLElement | null;
        expect(group).not.toBeNull();
        const headings = screen.getAllByRole('heading').map((h) => (h.textContent || '').trim()).filter(Boolean);
        return { headings, label: getGroupLabel(group!), hint: getGroupHint(group!, radios) };
      };

      renderWizard({}, 'cs');
      goToLastStep('cs');
      const cs = readStep();
      cleanup();
      localStorage.removeItem('bairight_agent_wizard_states');
      renderWizard({}, 'en');
      goToLastStep('en');
      const en = readStep();
      setLocale('cs');

      // the step title is a heading whose text comes from the translation file
      const csTitle = cs.headings.find((h) => findKeyPath(translations.cs, h));
      expect(csTitle, `a heading on the cs count step comes from translations.cs (headings: ${cs.headings.join(' | ')})`).toBeDefined();
      const titlePath = findKeyPath(translations.cs, csTitle!)!;
      const enTitle = getByPath(translations.en, titlePath);
      expect(typeof enTitle).toBe('string');
      expect(en.headings).toContain((enTitle as string).trim());
      expect(enTitle).not.toBe(csTitle);

      // the hint comes from the same key in both languages
      const hintPath = findKeyPath(translations.cs, cs.hint);
      expect(hintPath, `cs hint "${cs.hint}" is in translations.cs`).not.toBeNull();
      expect(getByPath(translations.en, hintPath!)).toBe(en.hint);
      expect(cs.hint).not.toBe(en.hint);
      expect(cs.hint).not.toBe(csTitle);

      // no emojis in title or hint
      for (const s of [csTitle!, en.hint, cs.hint, enTitle as string]) {
        expect(s).not.toMatch(/\p{Extended_Pictographic}/u);
      }
    });
  });
});

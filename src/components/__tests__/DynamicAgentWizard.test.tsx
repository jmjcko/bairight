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

    // Step through the 4 steps
    for (let i = 0; i < 4; i++) {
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

    // Navigate to last step
    for (let i = 0; i < 4; i++) {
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
    for (let i = 0; i < 4; i++) {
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

    for (let i = 0; i < 4; i++) {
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
    for (let i = 0; i < 4; i++) {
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
// Ticket #1 — recommendation count selector (3, 4 or 5) on the last wizard step
// ===========================================================================
describe('Ticket #1: recommendation count selector on the last wizard step', () => {
  const LAST_STEP_INDEX = 4; // baseline step + 4 question steps of PRESET_ERGO_CHAIR_AGENT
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

  const goToLastStep = (loc: 'cs' | 'en' = 'cs') => {
    const re = loc === 'en' ? /^Continue$/i : /^Pokračovat$/i;
    for (let i = 0; i < LAST_STEP_INDEX; i++) {
      fireEvent.click(screen.getByRole('button', { name: re }));
    }
  };

  /** Radios of the count selector, keyed by their value (3, 4, 5). */
  const getCountRadios = () => {
    const radios = screen.queryAllByRole('radio');
    const byValue: Record<number, HTMLElement> = {};
    for (const r of radios) {
      const name = computeAccessibleName(r).trim();
      const m = name.match(/^([345])\b/) || (r.getAttribute('value') || '').match(/^([345])$/);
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

  const textNodesOutside = (container: HTMLElement, re: RegExp): number => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let count = 0;
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (container.contains(node)) continue;
      if (re.test(node.textContent || '')) count++;
    }
    return count;
  };

  it('AC-1: the last step shows a 3/4/5 selector with 3 preselected, a label and a one-line hint, no icons or emojis', () => {
    renderWizard();
    goToLastStep();

    const radios = getCountRadios();
    expect(Object.keys(radios).sort()).toEqual(['3', '4', '5']);
    expect(radios[3]).toBeChecked();
    expect(radios[4]).not.toBeChecked();
    expect(radios[5]).not.toBeChecked();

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

  it('AC-2: choosing 5 is reflected in the summary shown before submit', () => {
    renderWizard();
    goToLastStep();
    const group = getCountGroup();
    const before = textNodesOutside(group, /\b5\b/);
    fireEvent.click(getCountRadios()[5]);
    expect(getCountRadios()[5]).toBeChecked();
    const after = textNodesOutside(group, /\b5\b/);
    expect(after).toBeGreaterThan(before);
  });

  it('AC-3: the chosen 4 is kept after going back and changing an answer', () => {
    renderWizard();
    goToLastStep();
    fireEvent.click(getCountRadios()[4]);
    expect(getCountRadios()[4]).toBeChecked();

    // Go back one step and change the slider answer there
    fireEvent.click(screen.getByRole('button', { name: /Předchozí krok/i }));
    const slider = screen.getAllByRole('slider')[0];
    fireEvent.change(slider, { target: { value: '175' } });
    fireEvent.click(screen.getByRole('button', { name: /^Pokračovat$/i }));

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
      initialSavedAnswers: { daily_hours: 9, chair_budget: ['mid_tier'], recommendationCount: 9 },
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

    const radios = getCountRadios();
    const nativeNames = new Set<string>();
    for (const n of [3, 4, 5] as const) {
      const radio = radios[n];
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
      for (const other of [3, 4, 5].filter((x) => x !== n)) {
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
});

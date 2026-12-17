/**
 * Universal Agent Schema & Portable Markdown Serializer
 * Implements PRD Section 6.1 (Dynamic Wizard Generation) & 6.3 (Agent Persistence in Portable Markdown/YAML)
 */

export type WizardComponentType = 'chips' | 'slider' | 'dropdown' | 'brands' | 'text';

export interface WizardQuestionOption {
  label: string;
  value: string;
  description?: string;
  badge?: string;
}

export interface WizardSliderConfig {
  min: number;
  max: number;
  step: number;
  unit: string;
  defaultValue?: number;
}

export interface WizardQuestion {
  id: string;
  step: number;
  title: string;
  subtitle?: string;
  component: WizardComponentType;
  isMultiSelect?: boolean;
  options?: WizardQuestionOption[];
  sliderConfig?: WizardSliderConfig;
  defaultValue: any;
  /** Template for building the LLM prompt, e.g. "Požadavek na rozpočet: do {value} EUR." */
  promptForgeTemplate?: string;
}

export interface AgentVersionRecord {
  version: string;
  releasedAt: string;
  summary: string;
  changelog: string[];
}

export interface AgentWizardState {
  answers: Record<string, any>;
  currentStepIndex: number;
  isCompleted: boolean;
  result?: any;
  completedPrompt?: string;
  updatedAt?: string;
}

export interface UniversalAgentDefinition {
  id: string;
  name: string;
  category: string;
  icon: string;
  version: string;
  description: string;
  systemPrompt: string;
  questions: WizardQuestion[];
  createdAt: string;
  updatedAt?: string;
  author?: string;
  isCustom?: boolean;
  isManaged?: boolean;
  versionsHistory?: AgentVersionRecord[];
  /** Full pool of parameters discovered by the Parameter Research Agent */
  researchedParametersPool?: any[];
  /** Subset of parameters selected by the user (including custom ones) */
  selectedParameters?: any[];
  /** Target values configured by the user in the wizard */
  targetValues?: Record<string, any>;
  /** In-progress or completed wizard state synced across devices */
  wizardState?: AgentWizardState;
  /** Indicates if the user marked this shopping mission as completed/purchased */
  isPurchased?: boolean;
  /** ISO timestamp when marked as purchased */
  purchasedAt?: string;
}

export interface UniversalRecommendationItem {
  id: string;
  brand: string;
  model: string;
  matchScore: number;
  reasoning: string;
  pros: string[];
  cons: string[];
  keySpecs?: Record<string, string | number>;
}

export interface UniversalEvaluationResult {
  agentId: string;
  agentName: string;
  category: string;
  evaluatedAt: string;
  summaryAssessment: string;
  recommendations: UniversalRecommendationItem[];
  contraindicationsOrCaveats: string[];
  providerUsed?: string;
  isLiveAI?: boolean;
  promptSent?: string;
}

/**
 * Serializes a UniversalAgentDefinition into a portable Markdown document with YAML frontmatter.
 */
export function getHumanReadableOptionLabel(q: WizardQuestion, val: any, locale: string = 'cs'): string {
  if (val === undefined || val === null || val === '') return '';
  const isEn = locale === 'en';

  const resolveSingle = (v: any): string => {
    if (typeof v !== 'string') return String(v);
    if (isEn) {
      if (v === 'vysok_priorita' || v === 'Vysoká priorita') return 'High Priority';
      if (v === 'doporu_eno' || v === 'Doporučeno') return 'Recommended';
      if (v === 'nen_nutn' || v === 'Není nutné') return 'Optional';
    }
    if (q.options && q.options.length > 0) {
      const targetClean = v.replace(/_/g, ' ').toLowerCase();
      const found = q.options.find(
        (opt) => opt.value === v || opt.label.toLowerCase() === v.toLowerCase() || opt.value.replace(/_/g, ' ').toLowerCase() === targetClean
      );
      if (found) {
        let label = found.label;
        if (isEn) {
          if (label === 'Vysoká priorita') label = 'High Priority';
          if (label === 'Doporučeno') label = 'Recommended';
          if (label === 'Není nutné') label = 'Optional';
        }
        const cleanLabel = label.replace(/_/g, ' ');
        const cleanDesc = found.description ? found.description.replace(/_/g, ' ') : '';
        return cleanDesc ? `${cleanLabel} (${cleanDesc})` : cleanLabel;
      }
    }

    return v.replace(/_/g, ' ');
  };

  if (Array.isArray(val)) {
    return val.map(resolveSingle).filter(Boolean).join(', ');
  }

  return resolveSingle(val);
}

/** Allowed numbers of recommended products the user can choose on the last wizard step. */
export const RECOMMENDATION_COUNT_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export type RecommendationCount = (typeof RECOMMENDATION_COUNT_OPTIONS)[number];
export const DEFAULT_RECOMMENDATION_COUNT: RecommendationCount = 3;

export interface RecommendationCountWording {
  bestProducts: string;
  models: string;
}

export interface WizardStateCompletionLike {
  currentStepIndex?: unknown;
  isCompleted?: unknown;
  completedPrompt?: unknown;
}

/**
 * Recognizes whether a persisted wizard state represents a completed wizard
 * via its completion flag or compiled prompt, never by step index.
 */
export function isWizardStateCompleted(state: WizardStateCompletionLike | null | undefined): boolean {
  if (!state) return false;
  if (state.isCompleted === true) return true;
  return typeof state.completedPrompt === 'string' && state.completedPrompt.trim().length > 0;
}

/**
 * Single shared resolver for the wizard's starting step index across all state sources
 * (explicit prop, localStorage, cloud wizardState, and targetValues fallback).
 * Always clamps the resulting index to 0..N+1 (where N = stepGroupCount).
 */
export function resolveWizardStartStep(
  stepGroupCount: number,
  propIndex: number | null | undefined,
  savedState: WizardStateCompletionLike | null | undefined,
  initialShowResult?: boolean
): number {
  const maxStep = Math.max(1, stepGroupCount + 1);
  let raw = 0;
  if (typeof propIndex === 'number' && Number.isFinite(propIndex)) {
    raw = propIndex;
  } else if (initialShowResult === false && isWizardStateCompleted(savedState)) {
    raw = 0;
  } else if (typeof savedState?.currentStepIndex === 'number' && Number.isFinite(savedState.currentStepIndex)) {
    raw = savedState.currentStepIndex;
  }
  return Math.max(0, Math.min(maxStep, Math.trunc(raw)));
}

/**
 * Shared validator for the recommendation count (client restore + server routes).
 * Accepts only the integers 1 to 10 (or their plain numeric string form from JSON);
 * anything else — missing, out of range, fractional, free text — becomes 3.
 */
export function normalizeRecommendationCount(value: unknown): RecommendationCount {
  let n: number | undefined;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && /^\s*\d+\s*$/.test(value)) n = Number(value);
  if (typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 10) {
    return n as RecommendationCount;
  }
  return DEFAULT_RECOMMENDATION_COUNT;
}

/**
 * Shared wording helper for recommendation counts 1–10 in Czech and English.
 * Used across the compiled prompt, chat route, agent mission rewrite, and server summary.
 */
export function recommendationCountWording(value: unknown, locale: string = 'cs'): RecommendationCountWording {
  const n = normalizeRecommendationCount(value);
  if (locale === 'en') {
    return n === 1
      ? { bestProducts: 'best product', models: 'model' }
      : { bestProducts: `${n} best products`, models: 'models' };
  }
  if (n === 1) {
    return { bestProducts: 'nejvhodnější produkt', models: 'model' };
  }
  if (n <= 4) {
    return { bestProducts: `${n} nejvhodnější produkty`, models: 'modely' };
  }
  return { bestProducts: `${n} nejvhodnějších produktů`, models: 'modelů' };
}

/** "1" / "1 or 2" / "1, 2 or 3" — the counts below n that the agent must not fall back to (empty for 1). */
export function listCountsBelow(n: number, orWord: string): string {
  const nums = Array.from({ length: Math.max(0, n - 1) }, (_, i) => String(i + 1));
  return nums.length > 1 ? `${nums.slice(0, -1).join(', ')} ${orWord} ${nums[nums.length - 1]}` : nums.join('');
}

/**
 * Agent missions are usually phrased as "recommend 3 best ..." / "Doporuč 3 nejvhodnější ...".
 * Rewrites count-bearing phrases to the FR-8 wording for 1–10 while leaving unrelated digits intact.
 */
export function applyRecommendationCountToText(text: string, value: unknown): string {
  const n = normalizeRecommendationCount(value);
  if (n === DEFAULT_RECOMMENDATION_COUNT || !text) return text;

  const cs = recommendationCountWording(n, 'cs');
  const en = recommendationCountWording(n, 'en');
  const csAdj = n >= 5 ? 'nejvhodnějších' : 'nejvhodnější';
  const csBestAdj = n >= 5 ? 'nejlepších' : 'nejlepší';
  const csModelsPhrase = n === 1 ? 'nejvhodnější model' : `${n} ${csAdj} ${cs.models}`;
  const csBestProductsPhrase = n === 1 ? 'nejlepší produkt' : n <= 4 ? `${n} nejlepší produkty` : `${n} nejlepších produktů`;
  const csBestModelsPhrase = n === 1 ? 'nejlepší model' : `${n} ${csBestAdj} ${cs.models}`;
  const csChairsPhrase = n === 1
    ? 'nejvhodnější ergonomickou kancelářskou židli'
    : n <= 4
      ? `${n} nejvhodnější ergonomické kancelářské židle`
      : `${n} nejvhodnějších ergonomických kancelářských židlí`;
  const csCoffeePhrase = n === 1
    ? 'nejvhodnější kávovar'
    : n <= 4
      ? `${n} nejvhodnější kávovary`
      : `${n} nejvhodnějších kávovarů`;

  return text
    .replace(/\b3\s+nejvhodnější\s+produkty\b/gi, cs.bestProducts)
    .replace(/\b3\s+nejvhodnější\s+modely\b/gi, csModelsPhrase)
    .replace(/\b3\s+nejlepší\s+produkty\b/gi, csBestProductsPhrase)
    .replace(/\b3\s+nejlepší\s+modely\b/gi, csBestModelsPhrase)
    .replace(/\b3\s+nejvhodnější\s+ergonomické\s+kancelářské\s+židle\b/gi, csChairsPhrase)
    .replace(/\b3\s+nejvhodnější\s+kávovary\b/gi, csCoffeePhrase)
    .replace(/\b3\s+(nejvhodnější|nejlepší|nejlépe\s+hodnocené)\b/gi, (_m, adj: string) => {
      if (n === 1) return adj;
      const adjForm = n >= 5
        ? adj
            .replace(/nejvhodnější/i, 'nejvhodnějších')
            .replace(/nejlepší/i, 'nejlepších')
            .replace(/hodnocené/i, 'hodnocených')
        : adj;
      return `${n} ${adjForm}`;
    })
    .replace(/\b3\s+best\s+products\b/gi, en.bestProducts)
    .replace(/\b3\s+best\s+models\b/gi, n === 1 ? 'best model' : `${n} best models`)
    .replace(/\b3\s+most\s+suitable\s+products\b/gi, n === 1 ? 'most suitable product' : `${n} most suitable products`)
    .replace(/\b3\s+most\s+suitable\s+models\b/gi, n === 1 ? 'most suitable model' : `${n} most suitable models`)
    .replace(/\b3(\s+(?:best|most\s+suitable)\b)/gi, (_m, tail: string) => (n === 1 ? tail.trimStart() : `${n}${tail}`))
    .replace(/\b(top|recommend)\s+3\b/gi, `$1 ${n}`);
}

/**
 * Serializes a UniversalAgentDefinition into a portable Markdown document with YAML frontmatter.
 */
export function serializeAgentToMarkdown(
  agent: UniversalAgentDefinition,
  answers?: Record<string, any>,
  locale: string = 'cs'
): string {
  const effectiveAnswers = answers && Object.keys(answers).length > 0 ? answers : (agent.targetValues || {});
  const frontmatterObj: Record<string, any> = {
    id: agent.id,
    name: agent.name,
    category: agent.category,
    icon: agent.icon,
    version: agent.version,
    description: agent.description,
    createdAt: agent.createdAt,
    updatedAt: agent.updatedAt || new Date().toISOString(),
    isCustom: Boolean(agent.isCustom),
    isPurchased: Boolean(agent.isPurchased),
    purchasedAt: agent.purchasedAt,
    targetValues: effectiveAnswers,
  };

  const yamlString = JSON.stringify(frontmatterObj, null, 2);
  const executablePrompt = forgeAgentPrompt(agent, effectiveAnswers, [], locale);

  return `---
${yamlString}
---

# System Prompt & Evaluation Directives

${executablePrompt}
`.trim();
}

/**
 * Parses a UniversalAgentDefinition from a portable Markdown document with YAML/JSON frontmatter.
 */
export function parseAgentFromMarkdown(content: string): UniversalAgentDefinition {
  const match = content.match(/^---\s*([\s\S]*?)\s*---\s*([\s\S]*)$/);
  if (!match) {
    throw new Error('Invalid agent markdown format: Missing YAML frontmatter delimited by ---');
  }

  const rawHeader = match[1].trim();
  const systemPrompt = match[2].trim();

  let header: any;
  try {
    header = JSON.parse(rawHeader);
  } catch {
    // If not strict JSON, attempt key-value extraction for essential fields
    header = {
      id: rawHeader.match(/id:\s*"?(.*?)"?$/m)?.[1] || 'agent-custom',
      name: rawHeader.match(/name:\s*"?(.*?)"?$/m)?.[1] || 'Vlastní Nákupní Průvodce',
      category: rawHeader.match(/category:\s*"?(.*?)"?$/m)?.[1] || 'Všeobecné',
      icon: rawHeader.match(/icon:\s*"?(.*?)"?$/m)?.[1] || '',
      version: '1.0.0',
      description: 'Automaticky vygenerovaný nákupní agent',
      questions: [],
    };
  }

  return {
    id: header.id || `agent-${Date.now()}`,
    name: header.name || 'Nákupní Agent',
    category: header.category || 'Obecné',
    icon: header.icon || '',
    version: header.version || '1.0.0',
    description: header.description || '',
    systemPrompt: systemPrompt || 'Jsi specializovaný nákupní rádce. Pomoz uživateli vybrat nejvhodnější produkt.',
    questions: Array.isArray(header.questions) ? header.questions : [],
    createdAt: header.createdAt || new Date().toISOString(),
    updatedAt: header.updatedAt,
    author: header.author,
    isCustom: Boolean(header.isCustom),
    researchedParametersPool: header.researchedParametersPool,
    selectedParameters: header.selectedParameters,
    targetValues: header.targetValues,
  };
}

/**
 * Forges the structured prompt from the agent's questions and user's answers
 */
/**
 * Generates the Market Recency Directive enforcing the "Current Year - 2 Max" rule.
 * Eliminates outdated, EOL, and discontinued product recommendations across all models.
 */
export function getMarketRecencyDirective(isEn: boolean): string {
  const currentYear = new Date().getFullYear();
  const minAllowedYear = currentYear - 2;

  if (isEn) {
    return `### MARKET RECENCY DIRECTIVE (STRICT MANDATORY CONSTRAINT — CURRENT YEAR - 2 MAX):
- **Current Calendar / Market Year:** ${currentYear}
- **Earliest Allowed Release / Model Year:** ${minAllowedYear} (${currentYear} minus 2 max).
- **STRICT PROHIBITION ON OUTDATED / DISCONTINUED MODELS:**
  1. You are STRICTLY FORBIDDEN from recommending any products, hardware, or models released or introduced prior to ${minAllowedYear} (e.g. from ${minAllowedYear - 1}, ${minAllowedYear - 2} or older).
  2. You are STRICTLY FORBIDDEN from recommending discontinued, End-of-Life (EOL), or phased-out models that are no longer actively produced and widely stocked in major retail distribution.
  3. If user parameters or baseline experience reference a legacy model from before ${minAllowedYear}, you MUST automatically upgrade to its modern active generation/successor (${minAllowedYear}–${currentYear}).
  4. Every single recommended product MUST be verified to be in active production and currently available for purchase in retail as a modern model (${minAllowedYear}–${currentYear}).

### DIRECT ACTION MANDATE (NO EMPTY PROMISES):
- NEVER respond with an empty confirmation or future promise such as "I will do the research", "I understand and will perform the research", or "I will evaluate".
- When asked to "do the research again", "re-evaluate", "give recommendations", or "find products", you MUST IMMEDIATELY execute the research and deliver the full, structured product recommendations in this exact turn!`;
  }

  return `### ZÁVAZNÉ PRAVIDLO AKTUÁLNOSTI NABÍDKY (STRIKTNÍ LIMIT: SOUČASNÝ ROK - 2 MAX):
- **Aktuální rok trhu:** ${currentYear}
- **Nejstarší povolený modelový rok / datum uvedení:** ${minAllowedYear} (maximálně současný rok mínus 2).
- **STRIKTNÍ ZÁKAZ STARÝCH A VYBĚHOVÝCH PRODUKTŮ:**
  1. Je PŘÍSNĚ ZAKÁZÁNO doporučovat jakékoliv produkty, modely či hardware uvedené na trh před rokem ${minAllowedYear} (tj. modely z roku ${minAllowedYear - 1}, ${minAllowedYear - 2} a starší).
  2. Je PŘÍSNĚ ZAKÁZÁNO doporučovat výběhové (End-of-Life / EOL), doprodávané nebo již nevyráběné modely, které se již běžně neprodávají v maloobchodní síti.
  3. Pokud uživatel nebo parametry zmiňují starší modelovou řadu z dřívějších let, MUSÍŠ provést automatický generační posun a doporučit aktuálního nástupce z let ${minAllowedYear}–${currentYear}.
  4. Každý doporučený produkt MUSÍ být z aktuální produkce a v běžném prodeji na trhu (${minAllowedYear}–${currentYear}).

### PŘÍKAZ OKAMŽITÉHO VÝKONU (ZÁKAZ PRÁZDNÝCH SLIBŮ):
- NIKDY neodpovídej pouhým zdvořilostním potvrzením či budoucím slibem (např. NIKDY nepiš „Rozumím a provedu výzkum znovu“, „I will perform the research“ nebo „Podívám se na to“).
- Pokud uživatel napíše „do the research again“, „zkus to znovu“, „přehodnoť doporučení“ nebo zadá upřesnění, MUSÍŠ OKAMŽITĚ v této jediné odpovědi provést kompletní průzkum a doručit plně strukturovaná doporučení s konkrétními modely, odůvodněním, výhodami a kompromisy!`;
}

export function getNativeInterfaceAndBrandOriginDirective(isEn: boolean): string {
  if (isEn) {
    return `### NATIVE INTERFACE & MOUNTING STANDARD DIRECTIVE:
If the user specifies a mounting standard, dock, bracket, connector, or physical interface (e.g. Garmin/Wahoo mount, MagSafe, VESA 100x100, ISOFIX, Thunderbolt, Arca-Swiss):
1. NATIVE INTEGRATION FIRST: Recommended models MUST feature this interface natively integrated into their chassis/housing out-of-the-box.
2. BAN ON PASSING OFF ADAPTERS AS NATIVE: You are STRICTLY FORBIDDEN from claiming a product possesses an integrated mount/interface if it requires a separate add-on adapter, conversion clamp, or stick-on ring.
3. TRANSPARENT TRADE-OFF: If insufficient native models exist on the market, an adapter-based model may ONLY be suggested as a secondary alternative, with the required adapter and its drawbacks (extra leverage, weight, play) explicitly disclosed under Potential Trade-offs & Cons.

### BRAND ORIGIN & GEOGRAPHY VERIFICATION DIRECTIVE:
When applying geographic brand preferences or exclusions (e.g. "no Chinese brands", "European brands only"):
1. VERIFY FACTUAL HEADQUARTERS: Verify the brand's actual corporate headquarters and engineering origin before classifying or excluding it.
2. TAIWAN IS NOT MAINLAND CHINA: Brands headquartered in Taiwan (ROC — e.g. Giant, Merida, TSMC, Asus, Ravemen) MUST NOT be classified or excluded as Mainland Chinese brands unless explicitly specified by the user.
3. BRAND ORIGIN VS. ASSEMBLY LOCATION: Exclusions apply to brand origin and engineering oversight, not global subcontracted factory assembly.
4. UNBRANDED / NONAME TARGETING: A user exclusion of "Chinese brands" specifically targets unbranded, white-label, or noname marketplace products without domestic warranty or safety certification, not established engineering brands with authorized distribution.`;
  }

  return `### PRAVIDLO NATIVNÍHO ROZHRANÍ A MONTÁŽNÍCH STANDARDŮ:
Pokud uživatel v zadání požaduje specifické rozhraní, typ montáže, bajonet, konektor nebo standard (např. Garmin/Wahoo zámek, MagSafe, VESA, ISOFIX, Thunderbolt, Arca-Swiss):
1. NATIVNÍ INTEGRACE NA 1. MÍSTĚ: Doporučované modely MUSÍ mít toto rozhraní přímo a z výroby integrováno ve svém těle/šasi.
2. ZÁKAZ VYDÁVÁNÍ ADAPTÉRŮ ZA NATIVNÍ ŘEŠENÍ: Je přísně zakázáno tvrdit, že produkt disponuje integrovaným úchytem, pokud vyžaduje externí dokoupitelnou redukci, adaptér, redukční pásku či mezikus.
3. PRAVIDLO TRANSPARENTNÍHO KOMPROMISU: Produkt vyžadující externí redukci smí být nabídnut pouze jako nouzová alternativa (pokud na trhu neexistuje dostatek nativních modelů), přičemž nutnost redukce a její nevýhody (větší páka, vůle, vyšší váha) MUSÍ být explicitně uvedeny v sekci Potenciální kompromisy a nevýhody.

### PROTOKOL OVĚŘENÍ GEOGRAFICKÉHO PŮVODU ZNAČEK:
Pokud uživatel v pravidlech zakáže nebo preferuje geografickou skupinu značek (např. „čínské značky“, „evropské“, „americké“):
1. FAKTICKÉ OVĚŘENÍ CENTRÁLY ZNAČKY: Před zařazením či vyřazením modelu si MUSÍŠ ověřit zemi původu a oficiální sídlo značky (HQ / Country of Origin).
2. TCHAJ-WAN NENÍ PEVNINSKÁ ČÍNA: Pokud uživatel zakáže „čínské značky“, zákaz se vztahuje na značky se sídlem v pevninské Číně (PRC). Značky s centrálou na Tchaj-wanu (Taiwan / ROC — např. Giant, Merida, TSMC, Asus, Ravemen) NIKDY nesmíš svévolně vyřadit jako „čínské“, ledaže to uživatel explicitně definoval.
3. PŮVOD ZNAČKY VS. MONTÁŽNÍ LOKACE: Zákaz geografické skupiny se vztahuje na zemi původu a inženýrství značky, nikoliv na místo fyzické montáže subdodavatelů (pokud mezinárodní značka montuje v Asii pod vlastní přísnou kontrolou kvality, NENÍ to čínská značka).
4. CÍLENÍ NA NONAME PRODUKTY: Pokud uživatel zadá zákaz čínských produktů, primárním cílem je eliminace necertifikovaných „white-label“ a „noname“ výrobků z asijských online tržišť bez oficiálního západního zastoupení a servisu. Etablované technologické značky s mezinárodními certifikacemi posuzuj podle jejich reálné inženýrské reputace.`;
}

export function forgeAgentPrompt(
  agent: UniversalAgentDefinition,
  answers: Record<string, any>,
  ragFacts?: Array<{ fact: string; category: string }>,
  locale: string = 'cs',
  purchasedHistory?: Array<{ name: string; category: string; targetValues?: Record<string, any> }>
): string {
  const isEn = locale === 'en';
  const answeredBlocks: string[] = [];
  const n = normalizeRecommendationCount(answers?.recommendationCount);

  const rawSystemPrompt = (agent.systemPrompt || '').trim();
  const rawBaseSystemPrompt = rawSystemPrompt
    .split(/### (?:User Specified & Tuned Parameters|Uživatelsky specifikované a vytuněné parametry|MANDATORY & BINDING USER REQUIREMENTS|STRIKTNÍ A ZÁVAZNÉ POŽADAVKY UŽIVATELE)/)[0]
    .trim();
  let baseSystemPrompt = rawBaseSystemPrompt
    .replace(/(?:RESPONSE FORMATTING MANDATE|MANDÁT FORMÁTOVÁNÍ ODPOVĚDI)[\s\S]*?(?=(?:###|$))/gi, '')
    .replace(/###\s*\d+\.\s*\[(?:Full Model Name|Přesný název modelu)[\s\S]*?(?=(?:###|$))/gi, '')
    .trim();

  if (!isEn) {
    baseSystemPrompt = baseSystemPrompt
      .replace(/^[#"'\s]*Expert shopping advisor for\s+/i, 'Expertní nákupní poradce pro ')
      .replace(/^[#"'\s]*Expert purchasing consultant for\s+/i, 'Expertní nákupní poradce pro ')
      .replace(/^[#"'\s]*Expert advisor for\s+/i, 'Expertní nákupní poradce pro ')
      .replace(/^[#"'\s]*Specialist in\s+/i, 'Specialista na ')
      .replace(/^[#"'\s]*Specialist:\s*/i, 'Specialista: ')
      .replace(/^[#"'\s]*You are an expert shopping advisor for\s+/i, 'Jsi expertní nákupní poradce pro ');
  } else {
    baseSystemPrompt = baseSystemPrompt
      .replace(/^[#"'\s]*Expertní nákupní poradce pro\s+/i, 'Expert shopping advisor for ')
      .replace(/^[#"'\s]*Specialista na\s+/i, 'Specialist in ')
      .replace(/^[#"'\s]*Specialista:\s*/i, 'Specialist: ')
      .replace(/^[#"'\s]*Jsi expertní nákupní poradce pro\s+/i, 'You are an expert shopping advisor for ');
  }

  baseSystemPrompt = applyRecommendationCountToText(baseSystemPrompt, n);

  // Helper: convert snake_case to Title Case (e.g. "road_running" -> "Road Running")
  const toTitleCase = (s: string): string =>
    s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  // Helper: translate skip values to locale-appropriate text
  // Handles both the internal __SKIP__ marker and legacy hardcoded Czech skip values
  const translateSkipValue = (v: string): string => {
    if (v === '__SKIP__') {
      return isEn ? 'Not important / No preference' : 'Není důležité';
    }
    const skipPatterns = ['není důležité', 'neni dulezite', 'nevím', 'přeskočit'];
    const normalized = v.toLowerCase().trim();
    if (skipPatterns.some((p) => normalized.includes(p))) {
      return isEn ? 'Not important / No preference' : 'Není důležité';
    }
    return v;
  };

  for (const q of agent.questions) {
    const val = answers[q.id];
    if (val !== undefined && val !== null && val !== '') {
      let formattedVal = val;
      if (typeof val === 'object' && val !== null && !Array.isArray(val) && ('preferred' in val || 'forbidden' in val)) {
        const pref = Array.isArray(val.preferred) ? val.preferred.join(', ') : (typeof val.preferred === 'string' ? val.preferred.trim() : '');
        const forb = Array.isArray(val.forbidden) ? val.forbidden.join(', ') : (typeof val.forbidden === 'string' ? val.forbidden.trim() : '');
        const prefText = pref 
          ? (isEn ? `Preferred Brands: [${pref}]` : `Preferované značky: [${pref}]`) 
          : (isEn ? 'No brand restrictions (Open selection)' : 'Bez omezení značek (otevřený výběr)');
        const forbText = forb 
          ? (isEn ? `Strictly Forbidden Brands (NEVER recommend): [${forb}]` : `Striktně zakázané značky (NIKDY nedoporučovat): [${forb}]`) 
          : (isEn ? 'No forbidden brands' : 'Žádné zakázané značky');
        formattedVal = `${prefText}; ${forbText}`;
      } else if (typeof val === 'string') {
        // 1) Check for hardcoded Czech skip values first
        formattedVal = translateSkipValue(val);
        // 2) Resolve label from options if available
        if (q.options) {
          const matchedOpt = q.options.find((o) => o.value === val);
          if (matchedOpt && matchedOpt.label) {
            formattedVal = translateSkipValue(matchedOpt.label);
          } else if (formattedVal === val) {
            // No option match and not a skip value — convert snake_case to Title Case
            formattedVal = toTitleCase(val);
          }
        } else if (formattedVal === val && val.includes('_')) {
          // No options array at all — convert snake_case to Title Case
          formattedVal = toTitleCase(val);
        }
      } else if (Array.isArray(val)) {
        const resolveItem = (v: any): string => {
          const s = String(v);
          // Check for skip values first
          const translated = translateSkipValue(s);
          if (translated !== s) return translated;
          // Try to resolve label from question options
          if (q.options) {
            const opt = q.options.find((o) => o.value === s);
            if (opt?.label) return translateSkipValue(opt.label);
          }
          // Fallback: convert snake_case to Title Case
          return toTitleCase(s);
        };
        formattedVal = val.length > 0 
          ? val.map(resolveItem).join(', ') 
          : (isEn ? 'No specific choice' : 'Žádná specifická volba');
      }
      if (q.sliderConfig) {
        formattedVal = `${val} ${q.sliderConfig.unit}`;
      }

      if (q.promptForgeTemplate) {
        answeredBlocks.push(q.promptForgeTemplate.replace('{value}', String(formattedVal)));
      } else {
        answeredBlocks.push(`- **${q.title}:** ${formattedVal}`);
      }
    }
  }

  // Support dynamically added custom parameters (e.g. Budget/Price cap, extra constraints)
  if (answers.customParameters && Array.isArray(answers.customParameters)) {
    for (const cp of answers.customParameters) {
      if (cp && cp.name && cp.value) {
        answeredBlocks.push(`- **${cp.name}:** ${cp.value}`);
      }
    }
  }

  if (answers.baselineModel || answers.baselineLikes || answers.baselineDislikes) {
    const modelText = answers.baselineModel ? String(answers.baselineModel).trim() : (isEn ? 'Not specified' : 'Nespecifikováno');
    const likesText = answers.baselineLikes ? String(answers.baselineLikes).trim() : (isEn ? 'None specified' : 'Žádné nespecifikovány');
    const dislikesText = answers.baselineDislikes ? String(answers.baselineDislikes).trim() : (isEn ? 'None specified' : 'Žádné nespecifikovány');

    if (isEn) {
      answeredBlocks.push(`- **User's Current Baseline Product & Experience:**`);
      answeredBlocks.push(`  - **Current Model Owned:** ${modelText}`);
      answeredBlocks.push(`  - **Features Liked (Must Retain):** ${likesText}`);
      answeredBlocks.push(`  - **Pain Points & Frustrations (Must Improve/Fix):** ${dislikesText}`);
      answeredBlocks.push(`  - **DIRECTIVE:** In your top ${n} recommendations, explicitly contrast each recommended model against their current baseline (${modelText}) and explain how it solves their specified pain points while preserving what they liked.`);
    } else {
      answeredBlocks.push(`- **Stávající produkt a zkušenost uživatele:**`);
      answeredBlocks.push(`  - **Dosud používaný model:** ${modelText}`);
      answeredBlocks.push(`  - **Co vyhovuje (zachovat):** ${likesText}`);
      answeredBlocks.push(`  - **Co vadí / nefunkční (zlepšit/vyřešit):** ${dislikesText}`);
      answeredBlocks.push(`  - **ZÁVAZNÁ INSTRUKCE:** Ve svých top ${n} doporučeních explicitně porovnej každý doporučený model se stávajícím produktem (${modelText}) a vysvětli, jak nový model řeší a odstraňuje dosavadní nedostatky a zachovává vyhovující vlastnosti.`);
    }
  }

  const ragHeader = isEn 
    ? '\n### USER KNOWLEDGE HISTORY & RAG FACTS:' 
    : '\n### ZNALOSTNÍ HISTORIE & RAG FAKTA UŽIVATELE:';
  const ragSection = ragFacts && ragFacts.length > 0
    ? `${ragHeader}\n${ragFacts.map((f) => `- [${f.category}] ${f.fact}`).join('\n')}\n`
    : '';

  let historySection = '';
  if (purchasedHistory && purchasedHistory.length > 0) {
    const list = purchasedHistory.map((item) => {
      const specs = item.targetValues ? Object.entries(item.targetValues).slice(0, 4).map(([k, v]) => `${k}: ${v}`).join(', ') : '';
      return `- ${item.name} (${item.category})${specs ? ` [${specs}]` : ''}`;
    }).join('\n');
    historySection = isEn
      ? `\n### COMPLETE USER PURCHASE HISTORY & CROSS-CATEGORY CONTEXT:\n${list}\n- **CROSS-CATEGORY MANDATE:** You have access to the user's complete purchase history. You must maintain cross-category consistency (e.g. transfer foot shape/size from cycling shoes to running shoes, transfer ergonomic preferences across workspaces).\n`
      : `\n### KOMPLETNÍ HISTORIE NÁKUPŮ & KŘÍŽOVÝ KONTEXT UŽIVATELE:\n${list}\n- **ZÁVAZNÁ KŘÍŽOVÁ HARMONIZACE:** Máš k dispozici kompletní historii předchozích nákupů uživatele. Zachovej kontinuitu parametrů napříč kategoriemi (např. přenes šířku a velikost chodidla z bot na kolo do běžeckých bot, zohledni ergonomické nároky z kanceláře do domácího vybavení).\n`;
  }

  const enWording = recommendationCountWording(n, 'en');
  const csWording = recommendationCountWording(n, 'cs');
  const modelList = Array.from({ length: n }, (_, i) => `Model ${i + 1}`).join(', ');
  const enBelowClause = n === 1
    ? ''
    : ` Under NO circumstances are you allowed to output only ${listCountsBelow(n, 'or')} ${n === 2 ? 'product' : 'products'}!`;
  const enCapClause = n !== 3 ? ` Return no more than ${n} ${enWording.models}.` : '';
  const enNicheBlock = n === 1
    ? `### NICHE CONSTRAINT RELAXATION PROTOCOL:
If user requirements are extremely narrow or niche such that an exact 100% match does not exist on the active market, provide the closest top-tier market contender as #1 and explicitly explain the trade-off in the rationale.`
    : `### NICHE CONSTRAINT RELAXATION PROTOCOL:
If user requirements are extremely narrow or niche such that fewer than ${n} exact 100% matches exist on the active market (e.g. rare vertical dual-drawer air fryers, specific combinations of rare materials or capacity):
1. Recommend the exact 100% match(es) for slot #1${n >= 3 ? ' (and slot #2 if available)' : ''}.
2. For remaining slots (#2), provide the closest top-tier market contenders (e.g. closest form-factor, closest volume, or nearest premium alternative), and explicitly explain the trade-off in the rationale (e.g. "Alternative note: While this model features vertical stacked dual baskets, its capacity is 9.5L instead of 10L+"). NEVER omit ${n === 2 ? 'model #2' : `models #2 to #${n}`}!`;

  const csBelowClause = n === 1
    ? ''
    : ` Za ŽÁDNÝCH okolností nesmíš vygenerovat pouze ${listCountsBelow(n, 'nebo')} ${n === 2 ? 'model' : csWording.models}!`;
  const csCapClause = n !== 3 ? ` Vygeneruj nejvýše ${n} ${csWording.models}.` : '';
  const csNicheBlock = n === 1
    ? `### PROTOKOL PRO ÚZKÉ / NICHE POŽADAVKY:
Pokud jsou požadavky uživatele tak specifické či úzké, že na aktivním trhu neexistuje stoprocentní shoda, uveď nejbližší špičkovou tržní alternativu s jasným vysvětlením kompromisu.`
    : `### PROTOKOL PRO ÚZKÉ / NICHE POŽADAVKY:
Pokud jsou požadavky uživatele tak specifické či úzké, že na aktivním trhu ${n === 2 ? 'neexistují 2 stoprocentní modely' : `neexistuje ${n} stoprocentních modelů`} (např. vzácné vertikální horkovzdušné fritézy s koši nad sebou, specifické kombinace materiálů a objemu):
1. Stoprocentní shodu (shody) uveď na pozici #1${n >= 3 ? ' (a případně #2)' : ''}.
2. ${n === 2 ? 'Na zbývající pozici (#2) doplň nejbližší špičkovou tržní alternativu' : `Na zbývající pozice (#2 až #${n}) doplň nejbližší špičkové tržní alternativy`} (např. nejbližší konstrukční form-factor nebo objem) a v odůvodnění transparentně vysvětli kompromis (např. „Poznámka k alternativě: Model nabízí vertikální uspořádání košů nad sebou, avšak s objemem 9.5 L namísto požadovaných 10+ L“). NIKDY ${n === 2 ? 'položku #2 nevynechávej' : `položky #2 až #${n} nevynechávej`}!`;

  const enItems = Array.from({ length: n }, (_, i) => `### ${i + 1}. [Brand & Exact Model Name #${i + 1}] (Match: XX %)
- **Why this model fits:** Detailed rationale directly referencing the user's specified parameters${i === 0 ? '' : ' (or closest alternative with clear trade-off note)'}.
- **Key Pros & Advantages:**
  - Advantage 1
  - Advantage 2
- **Potential Trade-offs & Cons:**
  - Consideration 1`).join('\n\n');
  const csItems = Array.from({ length: n }, (_, i) => `### ${i + 1}. [Značka a přesný název modelu #${i + 1}] (Shoda: XX %)
- **Proč právě tento model:** Detailní odůvodnění s přímým odkazem na zadané parametry${i === 0 ? ' uživatele' : ' (nebo nejbližší alternativa s vysvětlením kompromisu)'}.
- **Klíčové výhody:**
  - Výhoda 1
  - Výhoda 2
- **Potenciální kompromisy a nevýhody:**
  - Nevýhoda / kompromis 1`).join('\n\n');

  if (isEn) {
    return `
${baseSystemPrompt}

### MANDATORY & BINDING USER REQUIREMENTS:
All user-specified parameters and values listed below are STRICTLY BINDING. As an expert advisor, you MUST 100% adhere to every single parameter and value. You are strictly forbidden from recommending products that violate specified preferences, forbidden brands, budget caps, or biometric/health constraints!

### IMMEDIATE RECOMMENDATION DIRECTIVE (DO NOT DELAY WITH PRELIMINARY INTERVIEWS):
All user-specified parameters, biometrics, preferences, and answers are ALREADY GATHERED and listed below.
1. PRIMARY MANDATE: You MUST output your ${n === 1 ? 'top 1' : `top ${n}`} specific product model ${n === 1 ? 'recommendation' : 'recommendations'} IMMEDIATELY in this first response based on the provided parameters. Do NOT delay or block your recommendations with preliminary questions or conversational interviews.
2. OPTIONAL REFINEMENT AT THE END: Only AFTER delivering ${n === 1 ? 'the full model recommendation' : `all ${n} full model recommendations`} with pros/cons, if you notice any subtle or omitted technical nuance (e.g. niche sizing, unusual kitchen clearance, specific accessory compatibility), you may propose 1–2 optional follow-up questions at the very end of your response to allow the user to refine the choice further.

### MANDATORY ${n}-MODEL OUTPUT REQUIREMENT:
You MUST ALWAYS recommend and output EXACTLY ${n} distinct product ${enWording.models} (${modelList}).${enBelowClause}${enCapClause}

${enNicheBlock}

${answeredBlocks.join('\n')}
${ragSection}

${getMarketRecencyDirective(true)}

${getNativeInterfaceAndBrandOriginDirective(true)}

### CRITICAL LANGUAGE DIRECTIVE:
You MUST communicate and output all recommendations, rationale, exact product model names, key advantages, trade-offs, and user responses strictly in fluent, natural English.

### REQUIRED RESPONSE FORMAT (HUMAN-READABLE MARKDOWN):
Respond strictly in clean, human-readable Markdown using the following structure (DO NOT USE JSON or YAML).
STRICT LINE BREAK DIRECTIVE: You MUST place each section header, why recommended rationale, pros list, and cons list on its own distinct NEW LINE. NEVER collapse bullet points onto a single inline text string.

# Expert Purchasing Recommendation: ${agent.name}

## Executive Summary & Selection Rationale
A concise 2-paragraph expert evaluation explaining how the chosen ${enWording.models} fulfill the user's specific parameters and requirements.

## Top ${n} Recommended Models

${enItems}

## Important Considerations & Buying Advice
Key warnings regarding sizing, compatibility, or specific purchasing nuances to verify before buying.
`.trim();
  }

  return `
${baseSystemPrompt}

### STRIKTNÍ A ZÁVAZNÉ POŽADAVKY UŽIVATELE:
Všechny níže uvedené parametry a hodnoty zadané uživatelem v průvodci jsou ZÁVAZNÉ A NEKOMPROMISNÍ. Jako expertní poradce je MUSÍŠ 100% respektovat. Je přísně zakázáno doporučovat produkty, které porušují zadané preference, zakázané značky, rozpočtové limity nebo biometrická a zdravotní omezení!

### PŘÍMÉ EXPERTNÍ DOPORUČENÍ (NEZDRŽOVAT ÚVODNÍM VYZVÍDÁNÍM):
Veškeré požadavky, parametry, biometrické míry a odpovědi uživatele jsou již ZADÁNY v sekci níže.
1. HLAVNÍ INSTRUKCE: V této první odpovědi MUSÍŠ ROVNOU vygenerovat kompletní doporučení s přesně ${n} ${n === 1 ? 'konkrétním produktovým modelem' : 'konkrétními produktovými modely'} na základě zadaných parametrů. NEZDRŽUJ ani neblokuj doporučení úvodními doplňujícími otázkami či interview.
2. VOLITELNÉ UPŘESNĚNÍ NA KONCI: Teprve PO dodání ${n === 1 ? 'doporučeného modelu' : `všech ${n} doporučených modelů`} včetně výhod a nevýhod můžeš na samotném konci odpovědi uvést 1–2 volitelné doplňující otázky, pokud vidíš specifickou nuanci (např. nestandardní rozměry, specifická kompatibilita příslušenství), kterou by uživatel mohl chtít dále upřesnit.

### GARANCE PŘESNĚ ${n} DOPORUČENÝCH PRODUKTŮ:
VŽDY MUSÍŠ doporučit a vygenerovat PŘESNĚ ${n} ${n === 1 ? 'konkrétní produktový model' : n <= 4 ? 'konkrétní produktové modely' : 'konkrétních produktových modelů'} (${modelList}).${csBelowClause}${csCapClause}

${csNicheBlock}

${answeredBlocks.join('\n')}
${ragSection}

${getMarketRecencyDirective(false)}

${getNativeInterfaceAndBrandOriginDirective(false)}

### CRITICAL LANGUAGE DIRECTIVE:
Directivně ukládám: Veškerá doporučení, konkrétní přesné názvy produktových modelů (např. Lenovo Legion Slim 5 16AHR8), odůvodnění, výhody a reakce MUSÍŠ komunikovat a generovat striktně v přirozené češtině (Čeština).

### POŽADOVANÝ FORMÁT ODPOVĚDI (HUMAN-READABLE MARKDOWN):
Odpověz přehledně v lidsky čitelném formátu Markdown s níže uvedenou strukturou (NEPOUŽÍVEJ JSON ANI YAML):

# Expertní nákupní doporučení: ${agent.name}

## Souhrnné hodnocení a strategie výběru
Stručné expertní shrnutí (2 odstavce), jak vybrané modely přesně řeší zadané parametry a potřeby uživatele.

## Top ${n} Doporučené Modely

${csItems}

## Důležitá upozornění a doporučení před nákupem
Doporučení a varování týkající se dimenzování, kompatibility nebo specifik před finálním nákupem.
`.trim();
}





/**
 * PRESET 1: Běžecká obuv a zdravotní podiatrie
 */
export const PRESET_SHOE_AGENT: UniversalAgentDefinition = {
  id: 'running_shoes',
  name: 'Běžecká obuv & Podiatrie kolene',
  category: 'Footwear & Podiatry',
  icon: '',
  version: '1.0.0',
  description: 'Prevence bolestí kolenních kloubů a patellofemorálního syndromu. Vyhodnocení šířky kopyta (2E/4E) a kolébkové podešve (Rocker).',
  systemPrompt: `Jsi špičkový ortopedický podiatr a běžecký biomechanik.
Tvým úkolem je doporučit 3 nejvhodnější modely běžecké obuvi dostupné na trhu přesně podle biometrie chodidla a kloubních potíží uživatele.
U každé boty vysvětli přesný anatomický důvod doporučení s ohledem na redukci tlaku v kolenním kloubu.`,
  questions: [
    {
      id: 'foot_size_eu',
      step: 1,
      title: 'Velikost chodidla (EU)',
      subtitle: 'Zadejte vaši obvyklou velikost běžecké obuvi.',
      component: 'slider',
      sliderConfig: { min: 36, max: 49, step: 0.5, unit: 'EU', defaultValue: 43 },
      defaultValue: 43,
      promptForgeTemplate: '- **Velikost obuvi:** {value}',
    },
    {
      id: 'foot_width',
      step: 1,
      title: 'Šířka kopyta / toeboxu',
      subtitle: 'Trpíte na otlaky malíků nebo potřebujete prostor pro prsty?',
      component: 'chips',
      isMultiSelect: false,
      options: [
        { label: 'Standardní šířka (D)', value: 'standard_d', description: 'Běžná konfekční šířka' },
        { label: 'Široké kopyto (2E Wide)', value: 'wide_2e', description: 'Širší prstová část pro prevenci Mortonova neuromu' },
        { label: 'Extrémně široké (4E Extra Wide)', value: 'extra_wide_4e', description: 'Pro široké nohy a ortopedické vložky' },
      ],
      defaultValue: 'wide_2e',
      promptForgeTemplate: '- **Šířka kopyta:** {value}',
    },
    {
      id: 'strike_mechanics',
      step: 2,
      title: 'Došlap a biomechanika hlezna',
      subtitle: 'Kde nejčastěji dopadáte na zem a jak rotuje kotník?',
      component: 'chips',
      isMultiSelect: false,
      options: [
        { label: 'Došlap na patu (Heel)', value: 'heel_strike', description: 'Vyžaduje vyšší tlumení pod patou' },
        { label: 'Neutrální došlap', value: 'neutral', description: 'Rovnoměrné zatížení' },
        { label: 'Pronace (vbočení)', value: 'overpronation', description: 'Kotník propadá dovnitř' },
        { label: 'Supinace (vnější hrana)', value: 'supination', description: 'Tlak na vnější hranu chodidla' },
      ],
      defaultValue: 'heel_strike',
      promptForgeTemplate: '- **Mechanika došlapu:** {value}',
    },
    {
      id: 'knee_condition',
      step: 3,
      title: 'Stav kolenních kloubů a potíže',
      subtitle: 'Máte bolesti kolen nebo opotřebovanou chrupavku?',
      component: 'chips',
      isMultiSelect: true,
      options: [
        { label: 'Artróza kolene (1.–3. st.)', value: 'knee_osteoarthritis', description: 'Vyžaduje kolébkovou podešev (rocker) a drop 4–8 mm' },
        { label: 'Bolest čéšky (Běžecké koleno)', value: 'patellofemoral_pain', description: 'Menší nárazy při dopadu' },
        { label: 'Plantární fasciitis (pata)', value: 'plantar_fasciitis', description: 'Vysoká podpora klenby' },
        { label: 'Bez potíží', value: 'no_pain', description: 'Zdravé klouby' },
      ],
      defaultValue: ['knee_osteoarthritis'],
      promptForgeTemplate: '- **Kloubní a zdravotní specifika:** {value}',
    },
    {
      id: 'budget_eur',
      step: 4,
      title: 'Orientační rozpočet na pár obuvi',
      subtitle: 'Nastavte vaši cenovou hladinu.',
      component: 'slider',
      sliderConfig: { min: 100, max: 260, step: 10, unit: 'EUR', defaultValue: 180 },
      defaultValue: 180,
      promptForgeTemplate: '- **Rozpočet:** do {value}',
    },
  ],
  createdAt: '2026-09-10T10:00:00.000Z',
};

/**
 * PRESET 2: Ergonomické sezení & kancelářská židle
 */
export const PRESET_ERGO_CHAIR_AGENT: UniversalAgentDefinition = {
  id: 'ergo_seating',
  name: 'Ergonomické sezení & kancelář',
  category: 'Ergonomics & Spine',
  icon: '',
  version: '1.0.0',
  description: 'Prevence bolestí bederní páteře, synchronní mechanika židle, nastavení sedáku pro celodenní práci.',
  systemPrompt: `Jsi certifikovaný ergonom a fyzioterapeut specializovaný na pracovní prostředí a sedací nábytek.
Tvým úkolem je doporučit 3 nejvhodnější ergonomické kancelářské židle, které reálně existují na trhu, podle tělesných proporcí a bolestí zad uživatele.
U každé židle popiš přesné anatomické odůvodnění a synchronní mechanismus.`,
  questions: [
    {
      id: 'daily_hours',
      step: 1,
      title: 'Denní doba strávená sezením',
      subtitle: 'Kolik hodin denně v průměru sedíte u počítače?',
      component: 'slider',
      sliderConfig: { min: 2, max: 14, step: 1, unit: 'hodin/den', defaultValue: 8 },
      defaultValue: 8,
      promptForgeTemplate: '- **Doba sezení:** {value}',
    },
    {
      id: 'spine_pain_areas',
      step: 2,
      title: 'Bolestivá místa a potíže zad',
      subtitle: 'Kde vás nejčastěji po práci bolí tělo?',
      component: 'chips',
      isMultiSelect: true,
      options: [
        { label: 'Bederní páteř (Lumbální)', value: 'lumbar_pain', description: 'Nutná stavitelná bederní opěrka' },
        { label: 'Krční páteř a šíje', value: 'cervical_pain', description: 'Nutná 3D hlavová opěrka' },
        { label: 'Bolest kostrče a sedacích hrbolů', value: 'coccyx_pressure', description: 'Požadavek na paměťovou pěnu nebo síťovaný sedák' },
        { label: 'Karpály a zápěstí', value: 'carpal_tunnel', description: '3D/4D nastavitelné područky' },
      ],
      defaultValue: ['lumbar_pain'],
      promptForgeTemplate: '- **Oblasti bolesti:** {value}',
    },
    {
      id: 'body_height_cm',
      step: 3,
      title: 'Tělesná výška uživatele (cm)',
      subtitle: 'Zásadní pro výšku opěradla a hloubku sedáku.',
      component: 'slider',
      sliderConfig: { min: 150, max: 205, step: 1, unit: 'cm', defaultValue: 180 },
      defaultValue: 180,
      promptForgeTemplate: '- **Výška postavy:** {value}',
    },
    {
      id: 'chair_budget',
      step: 4,
      title: 'Rozpočet na kancelářskou židli',
      subtitle: 'Kolik plánujete investovat do svého zdraví?',
      component: 'dropdown',
      options: [
        { label: 'Ekonomická třída (do 8 000 Kč / ~320 EUR)', value: 'budget_tier' },
        { label: 'Střední ergonomická (8 000 – 18 000 Kč / ~700 EUR)', value: 'mid_tier' },
        { label: 'Prémiová zdravotní (nad 18 000 Kč / např. Herman Miller, Steelcase)', value: 'premium_tier' },
      ],
      defaultValue: 'mid_tier',
      promptForgeTemplate: '- **Cenová kategorie:** {value}',
    },
  ],
  createdAt: '2026-09-11T09:00:00.000Z',
};

/**
 * PRESET 3: Domácí a kancelářské kávovary
 */
export const PRESET_COFFEE_AGENT: UniversalAgentDefinition = {
  id: 'coffee_machines',
  name: 'Kávovary & domácí espresso',
  category: 'Appliances & Coffee',
  icon: '',
  version: '1.0.0',
  description: 'Automatické i pákové kávovary podle vašich chuťových preferencí a náročnosti na údržbu.',
  systemPrompt: `Jsi profesionální barista a technolog kávovarů.
Doporuč 3 nejvhodnější kávovary dostupné na trhu přesně podle požadavků na rychlost přípravy, typ mléčné pěny a rozpočet.`,
  questions: [
    {
      id: 'coffee_preference',
      step: 1,
      title: 'Jakou kávu nejraději pijete?',
      subtitle: 'Zvolte vaše primární kávové nápoje.',
      component: 'chips',
      isMultiSelect: true,
      options: [
        { label: 'Espresso & Ristretto (čistá černá)', value: 'espresso' },
        { label: 'Cappuccino & Latte (mléčné nápoje)', value: 'milk_drinks' },
        { label: 'Americano / Velká káva', value: 'lungo_americano' },
      ],
      defaultValue: ['milk_drinks'],
      promptForgeTemplate: '- **Preferovaný typ kávy:** {value}',
    },
    {
      id: 'machine_type',
      step: 2,
      title: 'Míra automatizace vs. barista rituál',
      subtitle: 'Chcete jedno tlačítko nebo si hrát s mletím a pákou?',
      component: 'chips',
      isMultiSelect: false,
      options: [
        { label: 'Plnoautomat (stisk jednoho tlačítka)', value: 'automatic_bean_to_cup', description: 'Integrovaný mlýnek, minimum práce' },
        { label: 'Pákový kávovar (manuální příprava)', value: 'manual_portafilter', description: 'Skutečný rituál a maximální chuť' },
        { label: 'Kapslový systém (maximální rychlost)', value: 'capsule_machine', description: 'Zero údržba, rychlá káva' },
      ],
      defaultValue: 'automatic_bean_to_cup',
      promptForgeTemplate: '- **Typ kávovaru:** {value}',
    },
    {
      id: 'daily_cups',
      step: 3,
      title: 'Počet šálků kávy denně',
      subtitle: 'Kolik káv se denně v domácnosti / kanceláři vypije?',
      component: 'slider',
      sliderConfig: { min: 1, max: 20, step: 1, unit: 'šálků', defaultValue: 3 },
      defaultValue: 3,
      promptForgeTemplate: '- **Kapacita:** {value} šálků/den',
    },
    {
      id: 'coffee_budget_eur',
      step: 4,
      title: 'Rozpočet na kávovar',
      subtitle: 'Orientační limit v EUR.',
      component: 'slider',
      sliderConfig: { min: 100, max: 1500, step: 50, unit: 'EUR', defaultValue: 600 },
      defaultValue: 600,
      promptForgeTemplate: '- **Rozpočet na kávovar:** do {value}',
    },
  ],
  createdAt: '2026-09-11T09:00:00.000Z',
};

export const INITIAL_UNIVERSAL_AGENTS: UniversalAgentDefinition[] = [
  PRESET_SHOE_AGENT,
  PRESET_ERGO_CHAIR_AGENT,
  PRESET_COFFEE_AGENT,
];



export function resolveAgentIcon(_icon?: string, _contextText?: string): string {
  // STRICT ZERO-EMOJI & ZERO-ICON DESIGN MANDATE (PRD Section 12 / AGENTS.md)
  // Emojis and generic icons are strictly prohibited across the user interface.
  return '';
}


export const compileAgentSystemPrompt = forgeAgentPrompt;

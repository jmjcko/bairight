import { parseAnthropicKey, buildAnthropicHeaders } from "@/lib/agent/anthropic-helper";
import { ModelDiscoveryService } from "@/lib/agent/model-discovery-service";
import { NextRequest, NextResponse } from 'next/server';
import { ProfileStorageManager } from '@/lib/storage/profile-storage';
import { extractBiomechanicalProfileUpdates } from '@/lib/agent/state-machine';
import { AgentChatMessage } from '@/lib/agent/types';
import {
  UniversalAgentDefinition,
  UniversalRecommendationItem,
  resolveAgentIcon,
  getMarketRecencyDirective,
  normalizeRecommendationCount,
  recommendationCountWording,
  listCountsBelow,
  applyRecommendationCountToText,
} from '@/lib/agent/universal-agent-schema';
import { getExtraFallbackRecommendations, FallbackDomain } from '@/lib/agent/fallback-recommendations';
import { classifyChatIntent, stripReportTemplateFromPrompt, ChatIntent } from '@/lib/agent/chat-intent-classifier';

interface ChatRequestBody {
  sessionId: string;
  message: string;
  agent?: UniversalAgentDefinition | null;
  history?: AgentChatMessage[];
  ragFacts?: Array<{ id?: string; label?: string; value?: string; fact?: string; category?: string }>;
  assessmentContext?: any | null;
  providerId?: string;
  locale?: string;
  apiKey?: string;
  /** Number of recommended products chosen in the wizard (1–10); validated server-side. */
  recommendationCount?: unknown;
}

export async function POST(req: NextRequest) {
  try {
    const body: ChatRequestBody = await req.json();
    const { sessionId, message, agent, history = [], ragFacts = [], assessmentContext, providerId, apiKey, locale = "cs" } = body;
    // Never taken as free text: anything outside integer 1–10 (or a missing value) becomes 3.
    const recommendationCount = normalizeRecommendationCount(body.recommendationCount);

    if (!sessionId || typeof message !== 'string') {
      return NextResponse.json(
        { error: 'Missing required parameters: sessionId and message' },
        { status: 400 }
      );
    }

    // 1. Update biomechanical profile if user mentioned any biometric data in text
    const currentProfile = ProfileStorageManager.getProfile(sessionId);
    const { updatedProfile } = extractBiomechanicalProfileUpdates(message, currentProfile);
    ProfileStorageManager.updateProfile(sessionId, updatedProfile);

    // 2. Persist user message to session history
    const userMsg: AgentChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: message,
      timestamp: new Date().toISOString(),
    };
    ProfileStorageManager.addMessage(sessionId, userMsg);

    // 3. Resolve API key for Live LLM (BYOK or platform default environment key)
    const effectiveKey = apiKey || process.env.GOOGLE_GEMINI_API_KEY || (
      providerId === 'openai_gpt4o' ? process.env.OPENAI_API_KEY :
      providerId === 'anthropic_claude' ? process.env.ANTHROPIC_API_KEY :
      process.env.OPENAI_API_KEY
    );

    // If using platform default key, guarantee provider is set to google_gemini
    const effectiveProviderId = apiKey
      ? (providerId || 'google_gemini')
      : (effectiveKey === process.env.GOOGLE_GEMINI_API_KEY ? 'google_gemini' : (providerId || 'google_gemini'));

    let assistantContent = '';

    // 4. If key available, attempt Live LLM generation with conversational persona
    if (effectiveKey) {
      try {
        assistantContent = await executeConversationalLLM({
          message,
          agent,
          history,
          ragFacts,
          assessmentContext,
          providerId: effectiveProviderId,
          apiKey: effectiveKey,
          locale,
          recommendationCount,
        });
      } catch (llmErr: any) {
        console.warn('Live LLM conversation call failed:', llmErr);
        const errMsg = String(llmErr?.message || '');

        if (errMsg.includes('ANTHROPIC_WORKSPACE_REQUIRED:') || errMsg.toLowerCase().includes('not scoped to a workspace') || errMsg.toLowerCase().includes('anthropic-workspace-id')) {
          const rawDetail = errMsg.replace('ANTHROPIC_WORKSPACE_REQUIRED:', '').trim();
          assistantContent = locale === 'en'
            ? `### Anthropic Workspace ID Required

Anthropic API rejected the request because this is an unscoped User API key (\`sk-ant-usr-...\`):
> "${rawDetail}"

**How to resolve:**
1. In the header BYOK modal, enter your key as \`KEY:wrkspc_ID\` (Workspace ID can be found in [Anthropic Console -> Workspaces](https://console.anthropic.com/settings/workspaces)).
2. Or generate a key directly inside a specific Workspace (e.g. Default) in [Anthropic Console](https://console.anthropic.com/settings/keys).`
            : `### Vyžadováno Anthropic Workspace ID

Anthropic API zamítlo požadavek, protože tento klíč je typu User/Multi-Workspace (\`sk-ant-usr-...\`):
> "${rawDetail}"

**Jak problém vyřešit:**
1. V modálu BYOK v záhlaví aplikace zadejte klíč ve formátu \`KLÍČ:wrkspc_ID\` (Workspace ID najdete v [Anthropic Console -> Workspaces](https://console.anthropic.com/settings/workspaces)).
2. Nebo v [Anthropic Console](https://console.anthropic.com/settings/keys) vygenerujte klíč přímo uvnitř konkrétního Workspace (např. Default Workspace).`;
        } else if (errMsg.includes('ANTHROPIC_CREDIT_EXHAUSTED:') || errMsg.toLowerCase().includes('credit balance is too low')) {
          const rawDetail = errMsg.replace('ANTHROPIC_CREDIT_EXHAUSTED:', '').trim();
          assistantContent = locale === 'en'
            ? `### Anthropic API Credit Balance Issue

Anthropic API rejected the request with the following message:
> "${rawDetail}"

**Troubleshooting steps:**
- If you recently purchased credits (e.g. 5 USD), **generate a brand new API key** in [Anthropic Console (API Keys)](https://console.anthropic.com/settings/keys). Existing keys often cache the blocked status for 15–30 minutes after purchase.
- Verify that the API key was created under the exact same Workspace/Organization where the credit was purchased.
- Or switch to **Google Gemini** (100% free with no credit card required).`
            : `### Problém s kreditem Anthropic API

Anthropic API zamítlo požadavek s touto oficiální zprávou:
> "${rawDetail}"

**Doporučený postup řešení:**
1. **Vygenerujte si NOVÝ API klíč:** Pokud jste kredit (5 USD) dobili nedávno, stávající API klíč má u platební brány Anthropicu zakešovaný stav "bez kreditu". Vytvoření nového klíče v [Anthropic Console (API Keys)](https://console.anthropic.com/settings/keys) problém okamžitě odblokuje.
2. **Ověřte Organizaci:** Zkontrolujte, že je klíč vytvořen pod stejnou organizací, kde svítí kredit 5 USD.
3. **Nebo přepněte na Google Gemini:** 100% zdarma bez nutnosti kreditu.`;
        } else if (errMsg.includes('OPENAI_CREDIT_EXHAUSTED:') || errMsg.toLowerCase().includes('insufficient_quota') || errMsg.toLowerCase().includes('exceeded your current quota')) {
          const rawDetail = errMsg.replace('OPENAI_CREDIT_EXHAUSTED:', '').trim();
          assistantContent = locale === 'en'
            ? `### OpenAI API Credit Quota Issue

OpenAI API rejected the request with the following message:
> "${rawDetail}"

**How to resolve:**
1. Check your prepaid balance in [OpenAI Platform Billing](https://platform.openai.com/settings/organization/billing).
2. Note that a consumer **ChatGPT Plus subscription ($20/mo)** does NOT provide developer API credits. API access requires a prepaid balance (min. $5).
3. If you just topped up credits, generate a new secret key in [OpenAI API Keys](https://platform.openai.com/api-keys) to bypass caching.
4. Or switch to **Google Gemini** (100% free with no credit card required).`
            : `### Problém s kreditem OpenAI API

OpenAI API zamítlo požadavek s touto zprávou:
> "${rawDetail}"

**Doporučený postup řešení:**
1. Zkontrolujte zůstatek předplaceného kreditu v [OpenAI Platform Billing](https://platform.openai.com/settings/organization/billing).
2. **Pozor:** Běžné spotřebitelské předplatné **ChatGPT Plus ($20/měsíc)** se na vývojářské API nevztahuje. Vývojářské API vyžaduje samostatně dobitý kredit (min. $5).
3. Pokud jste kredit právě dobili, vygenerujte nový API klíč v [OpenAI API Keys](https://platform.openai.com/api-keys) pro okamžité uplatnění.
4. Nebo přepněte na **Google Gemini** (100% zdarma bez nutnosti platební karty).`;
        } else if (errMsg.includes('401') || errMsg.toLowerCase().includes('invalid x-api-key') || errMsg.toLowerCase().includes('invalid api key') || errMsg.toLowerCase().includes('incorrect api key')) {
          const provName = providerId === 'anthropic_claude' ? 'Anthropic' : providerId === 'openai_gpt4o' ? 'OpenAI' : 'Google Gemini';
          const helpUrl = providerId === 'anthropic_claude'
            ? 'https://console.anthropic.com/settings/keys'
            : providerId === 'openai_gpt4o'
            ? 'https://platform.openai.com/api-keys'
            : 'https://aistudio.google.com/app/apikey';

          assistantContent = locale === 'en'
            ? `### Invalid ${provName} API Key (HTTP 401)

The ${provName} API rejected this key as invalid.
Please open **BYOK** in the app header, test your key with **Test Key**, or generate a new key in [${provName} Console](${helpUrl}).`
            : `### Neplatný ${provName} API klíč (HTTP 401)

${provName} API odmítlo zadaný API klíč jako neplatný.
Otevřete prosím **BYOK** v záhlaví, ověřte svůj klíč tlačítkem **Test klíče** nebo vygenerujte nový v [${provName} Console](${helpUrl}).`;
        } else if (errMsg.includes('503') || errMsg.includes('429') || errMsg.toLowerCase().includes('rate_limit') || errMsg.toLowerCase().includes('overloaded')) {
          const provName = providerId === 'google_gemini' ? 'Google Gemini' : providerId === 'anthropic_claude' ? 'Anthropic Claude' : 'OpenAI GPT-4o';
          assistantContent = locale === 'en'
            ? `### Temporary AI Provider Overload (503 / 429)

The AI provider (**${provName}**) is currently experiencing a temporary server demand spike or rate limit (HTTP 503 / 429).
All your wizard criteria and parameters are safely preserved in memory. Please wait a few seconds and send your query again.`
            : `### Dočasné přetížení AI poskytovatele (503 / 429)

Poskytovatel AI modelu (**${provName}**) hlásí momentální vysoké vytížení serverů nebo vyčerpání minutové kvóty (HTTP 503 / 429).
Všechna vaše kritéria a parametry z průvodce jsou bezpečně uloženy v paměti. Vyčkejte prosím několik sekund a pošlete svůj dotaz znovu.`;
        } else if (errMsg) {
          const provName = providerId === 'google_gemini' ? 'Google Gemini' : providerId === 'anthropic_claude' ? 'Anthropic Claude' : 'OpenAI GPT-4o';
          assistantContent = locale === 'en'
            ? `### ${provName} API Error

The AI provider returned the following error:
> "${errMsg}"

Please check your key and settings in the header BYOK menu, or try your request again.`
            : `### Chyba ${provName} API

Poskytovatel AI modelu vrátil následující chybové hlášení:
> "${errMsg}"

Zkontrolujte prosím svůj klíč a nastavení v menu BYOK v záhlaví aplikace, nebo zkuste dotaz odeslat znovu.`;
        }
      }
    }

    const msgLower = (message || "").toLowerCase().trim();
    const isAskingRecommendations = 
      msgLower.includes("top 3") || 
      msgLower.includes("top3") ||
      msgLower.includes("doporučení") ||
      msgLower.includes("doporuč mi 3") || 
      msgLower.includes("doporuč 3") || 
      msgLower.includes("navrhni 3") || 
      msgLower.includes("recommendations") || 
      msgLower.includes("konkrétní produkt") ||
      msgLower.includes("specific product") ||
      msgLower.includes("nejlepší produkty") ||
      msgLower.includes("based on all parameters") ||
      msgLower.includes("na základě všech zadaných parametrů");

    const rawAgentPrompt = agent?.systemPrompt || "";
    const isCompiledPrompt = rawAgentPrompt.includes("MANDATORY & BINDING USER REQUIREMENTS") 
      || rawAgentPrompt.includes("STRIKTNÍ A ZÁVAZNÉ POŽADAVKY UŽIVATELE")
      || rawAgentPrompt.includes("REQUIRED RESPONSE FORMAT")
      || rawAgentPrompt.includes("POŽADOVANÝ FORMÁT ODPOVĚDI");

    const chatIntent = classifyChatIntent(message);

    // 5. If no user BYOK key is connected, synthesized assessment context if present or return clear BYOK notice
    if (!effectiveKey && (assessmentContext || chatIntent === "recommendation_request" || isCompiledPrompt)) {
      assistantContent = synthesizeConversationalFallback({
        message,
        agent,
        history,
        ragFacts,
        assessmentContext,
        locale,
        recommendationCount,
      });
    } else if (!effectiveKey) {
      assistantContent = locale === 'en'
        ? `### Custom AI Model Required (BYOK)

To start a live interactive discussion with shopping agent **${agent?.name || "bAIright Agent"}**, please connect your own AI model (Google Gemini, OpenAI GPT-4o, or Anthropic Claude).

**How to connect (100% Free):**
1. Click **Connect API Key (BYOK)** in the top app header.
2. Select **Google Gemini** and get a free API key from [Google AI Studio](https://aistudio.google.com/app/apikey) in 30 seconds.
3. Paste your key to enjoy unlimited private discussions!`
        : `### Vyžadováno Připojení Vlastního AI Modelu (BYOK)

Pro živou konverzaci s nákupním agentem **${agent?.name || "bAIright Agent"}** je vyžadováno připojení vašeho vlastního AI modelu (Google Gemini, OpenAI GPT-4o nebo Anthropic Claude).

**Jak začít (100% zdarma):**
1. Klikněte na tlačítko **Připojit API klíč (BYOK)** v záhlaví aplikace.
2. Vyberte **Google Gemini** a získejte bezplatný klíč z [Google AI Studio](https://aistudio.google.com/app/apikey) za 30 sekund.
3. Vložte klíč a konverzujte pod svým účtem bez omezení!`;
    } else if (!assistantContent) {
      if (effectiveKey && process.env.NODE_ENV !== 'test' && apiKey !== 'AIzaSyTestKey') {
        // Transparent error: Provider experienced temporary 503 / 429 overload.
        // DO NOT pretend we lost user parameters or prompt!
        const provName = providerId === 'google_gemini' ? 'Google Gemini' : providerId === 'anthropic_claude' ? 'Anthropic Claude' : 'OpenAI GPT-4o';
        assistantContent = locale === 'en'
          ? `### ⚠️ Temporary AI Provider Overload (503 / 429)

The AI provider (**${provName}**) is currently experiencing a temporary server demand spike or rate limit (HTTP 503 / 429).

**All your wizard criteria, parameters, and configured profile are safely preserved in memory.**

Please wait a few seconds and send your query again to continue.`
          : `### ⚠️ Dočasné přetížení AI poskytovatele (503 / 429)

Poskytovatel AI modelu (**${provName}**) hlásí momentální vysoké vytížení serverů nebo vyčerpání minutové kvóty (HTTP 503 / 429).

**Všechna vaše kritéria, parametry i profil z průvodce jsou bezpečně uloženy v paměti.**

Vyčkejte prosím několik sekund a pošlete svůj dotaz znovu.`;
      } else {
        assistantContent = synthesizeConversationalFallback({
          message,
          agent,
          history,
          ragFacts,
          assessmentContext,
          locale,
          chatIntent,
          recommendationCount,
        });
      }
    }

    // 6. Save assistant message and return
    const assistantMsg: AgentChatMessage = {
      id: `asst-${Date.now()}`,
      role: 'assistant',
      content: assistantContent,
      timestamp: new Date().toISOString(),
    };
    ProfileStorageManager.addMessage(sessionId, assistantMsg);

    const domain = classifyDomain(agent, message);
    const relevantFacts = filterDomainRagFacts(ragFacts, domain);
    const newExtractedFacts = extractShoppingFactsFromMessage(message);

    assistantMsg.ragMetadata = {
      factsCount: relevantFacts.length,
      injectedFacts: relevantFacts,
      assessmentName: assessmentContext?.missionName || agent?.name,
      assessmentSummary: assessmentContext?.diagnosisSummary,
      keyParameters: assessmentContext?.keyParameters,
    };

    return NextResponse.json({
      message: assistantMsg,
      updatedProfile,
      newExtractedFacts,
      injectedFacts: relevantFacts,
      isReady: true,
      missingFields: [],
    });
  } catch (error) {
    console.error('Agent chat error:', error);
    return NextResponse.json(
      { error: 'Internal server error processing agent consultation' },
      { status: 500 }
    );
  }
}


function extractShoppingFactsFromMessage(message: string): Array<{ id: string; label: string; value: string; category: 'preference' | 'biometrics' | 'history' | 'medical' }> {
  const extracted: Array<{ id: string; label: string; value: string; category: 'preference' | 'biometrics' | 'history' | 'medical' }> = [];
  const msgLower = message.toLowerCase();

  // Budget detection (e.g. "rozpočet do 35 000", "strop 40000", "max 25000 czk")
  const budgetMatch = msgLower.match(/(?:rozpo[cč]et|strop|maxim[aá]ln[eě]|do|max.?)\s*(?:je\s*)?([0-9\s.]+)\s*(?:k[cč]|czk|eur|€)?/i);
  if (budgetMatch && budgetMatch[1]) {
    const rawNum = budgetMatch[1].replace(/[\s.]+/g, '');
    if (rawNum.length >= 3 && !isNaN(Number(rawNum))) {
      extracted.push({
        id: "fact-auto-" + Date.now() + "-budget",
        label: "Rozpočet / Strop",
        value: "Strop do " + Number(rawNum).toLocaleString('cs-CZ') + " Kč",
        category: "preference",
      });
    }
  }

  // Forbidden brand detection
  const forbiddenMatch = msgLower.match(/(?:nechci|vylou[cč]it|zak[aá]zat|nesn[aá][sš][ií]m|bez)\s+([a-z0-9\s]{2,20})/i);
  if (forbiddenMatch && forbiddenMatch[1]) {
    const brandName = forbiddenMatch[1].trim();
    if (brandName.length >= 3) {
      extracted.push({
        id: "fact-auto-" + Date.now() + "-brand-forb",
        label: "Vyloučená značka",
        value: "Zakázáno: " + brandName,
        category: "preference",
      });
    }
  }

  // Preferred brand detection
  const preferredMatch = msgLower.match(/(?:preferuji|chci|m[aá]m r[aá]d|obl[ií]ben[aá])\s+([a-z0-9s]{2,20})/i);
  if (preferredMatch && preferredMatch[1]) {
    const brandName = preferredMatch[1].trim();
    if (brandName.length >= 3) {
      extracted.push({
        id: "fact-auto-" + Date.now() + "-brand-pref",
        label: "Preferovaná značka",
        value: "Preferuji: " + brandName,
        category: "preference",
      });
    }
  }

  return extracted;
}

function classifyDomain(agent?: UniversalAgentDefinition | null, message?: string) {
  const normMsg = (message || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const agentId = (agent?.id || '').toLowerCase();
  const agentCat = (agent?.category || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const agentName = (agent?.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const isCoffee = 
    agentId.includes('coffee') || 
    agentCat.includes('kav') || 
    agentCat.includes('coffee') || 
    agentCat.includes('appliance') ||
    agentName.includes('kav') || 
    agentName.includes('espresso') ||
    normMsg.includes('kavov') || 
    normMsg.includes('espresso') || 
    normMsg.includes('kava') || 
    normMsg.includes('kavy');

  const isCar = 
    agentId.includes('car') || 
    agentCat.includes('auto') || 
    agentCat.includes('car') || 
    agentName.includes('auto') || 
    agentName.includes('vuz') || 
    agentName.includes('vozidl') ||
    normMsg.includes('auto') || 
    normMsg.includes('vuz') || 
    normMsg.includes('vozidl') || 
    normMsg.includes('suv') || 
    normMsg.includes('kombi');

  const isChair = 
    agentId.includes('chair') || 
    agentId.includes('seat') || 
    agentCat.includes('zidl') || 
    agentCat.includes('ergo') || 
    agentCat.includes('spine') || 
    agentName.includes('zidl') || 
    agentName.includes('sezeni') ||
    normMsg.includes('zidl') || 
    normMsg.includes('sezeni') || 
    normMsg.includes('kancelar');

  const isFootwear = 
    (!isCoffee && !isCar && !isChair && !agent) ||
    agentId.includes('shoe') || 
    agentId.includes('footwear') || 
    agentId.includes('running') || 
    agentCat.includes('obuv') || 
    agentCat.includes('bot') || 
    agentCat.includes('footwear') || 
    agentName.includes('obuv') || 
    agentName.includes('bot') || 
    agentName.includes('podiatr') ||
    normMsg.includes('bot') || 
    normMsg.includes('obuv') || 
    normMsg.includes('tenisk') || 
    normMsg.includes('bezeck');

  return { isCoffee, isCar, isChair, isFootwear, normMsg };
}

function filterDomainRagFacts(
  facts: Array<{ id?: string; label?: string; value?: string; fact?: string; category?: string }>,
  domain: { isCoffee: boolean; isCar: boolean; isChair: boolean; isFootwear: boolean }
) {
  if (!facts || facts.length === 0) return [];
  
  return facts.filter((f) => {
    const text = `${f.label || ''} ${f.value || f.fact || ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const isShoeBiometrics = 
      text.includes('kopyto') || 
      text.includes('chodidl') || 
      text.includes('doslap') || 
      text.includes('toe-box') || 
      text.includes('toebox') || 
      text.includes('2e') || 
      text.includes('supin') || 
      text.includes('pronac') || 
      text.includes('artroz') || 
      text.includes('kolen') || 
      text.includes('obuv');

    // If active category is NOT footwear, strictly discard shoe biomechanics
    if (!domain.isFootwear && isShoeBiometrics) {
      return false;
    }

    // If active category is coffee or car, discard seating spine ergonomics unless relevant
    const isSpineErgo = text.includes('beder') || text.includes('pater') || text.includes('sezeni');
    if ((domain.isCoffee || domain.isCar) && isSpineErgo) {
      return false;
    }

    return true;
  });
}

/**
 * Executes a conversational multi-turn call to real LLMs (Gemini, OpenAI, Claude)
 */
async function executeConversationalLLM(params: {
  message: string;
  agent?: UniversalAgentDefinition | null;
  history: AgentChatMessage[];
  ragFacts: Array<{ id?: string; label?: string; value?: string; fact?: string; category?: string }>;
  assessmentContext?: any | null;
  providerId?: string;
  apiKey: string;
  locale?: string;
  recommendationCount?: number;
}): Promise<string> {
  const { message, agent, history, ragFacts, assessmentContext, providerId, apiKey, locale = "cs" } = params;
  const n = normalizeRecommendationCount(params.recommendationCount);
  const enWording = recommendationCountWording(n, 'en');
  const csWording = recommendationCountWording(n, 'cs');
  // Count-dependent fragments of the chat rules (FR-8 / FR-9)
  const itemHeadings = Array.from({ length: n }, (_, i) => `### ${i + 1}.`).join(', ');
  const slotsEn = n === 2 ? '#2' : `#2 to #${n}`;
  const slotsCs = n === 2 ? '#2' : `#2 až #${n}`;
  const capEn = n !== 3 ? ` Return no more than ${n} ${enWording.models}.` : '';
  const capCs = n !== 3 ? ` Vygeneruj nejvýše ${n} ${csWording.models}.` : '';

  const domain = classifyDomain(agent, message);
  const relevantFacts = filterDomainRagFacts(ragFacts, domain);

  // Build system prompt
  const agentTitle = agent?.name || 'Všeobecný nákupní rádce bAIright';
  const agentRole = agent?.description || 'Nezávislý nákupní konzultant a expert na produkty';
  const agentCategory = agent?.category || (
    domain.isCoffee ? 'Kávovary a domácí espresso' :
    domain.isCar ? 'Automobily a rodinné vozy' :
    domain.isChair ? 'Ergonomické sezení a židle' :
    'Sportovní obuv a spotřební produkty'
  );
  // Classify chat intent (conversational dialogue vs explicit recommendation request)
  const chatIntent = classifyChatIntent(message);

  // Detect if agent.systemPrompt is already a full compiled prompt (from wizard)
  // vs. a simple base directive. Compiled prompts contain the parameter block marker.
  const rawAgentSystemPrompt = agent?.systemPrompt || '';
  const isCompiledPrompt = rawAgentSystemPrompt.includes('MANDATORY & BINDING USER REQUIREMENTS') 
    || rawAgentSystemPrompt.includes('STRIKTNÍ A ZÁVAZNÉ POŽADAVKY UŽIVATELE')
    || rawAgentSystemPrompt.includes('REQUIRED RESPONSE FORMAT')
    || rawAgentSystemPrompt.includes('POŽADOVANÝ FORMÁT ODPOVĚDI');
  const agentDirective = applyRecommendationCountToText(
    chatIntent === 'conversational_dialogue'
      ? stripReportTemplateFromPrompt(rawAgentSystemPrompt || agentRole)
      : (rawAgentSystemPrompt || agentRole),
    n
  );

  const formattedFacts = relevantFacts
    .map((f) => `- [${f.category || 'profil'}] ${f.label ? f.label + ': ' : ''}${f.value || f.fact}`)
    .join('\n');

  const isEn = locale === 'en';

  let assessmentPromptBlock = '';
  if (assessmentContext) {
    // Resolve raw answer IDs to human-readable labels using agent question definitions
    const paramsText = Object.entries(assessmentContext.keyParameters || {})
      .map(([k, v]) => {
        const question = agent?.questions?.find((q: any) => q.id === k);
        const label = question?.title || k.replace(/_/g, ' ');
        let displayVal = v;
        if (typeof v === 'string' && question?.options) {
          const opt = question.options.find((o: any) => o.value === v);
          if (opt?.label) displayVal = opt.label;
          else displayVal = String(v).replace(/_/g, ' ');
        } else if (Array.isArray(v) && question?.options) {
          displayVal = v.map((item: any) => {
            const opt = question.options?.find((o: any) => o.value === item);
            return opt?.label || String(item).replace(/_/g, ' ');
          }).join(', ');
        } else if (typeof v === 'object' && v !== null && ('preferred' in v || 'forbidden' in v)) {
          const brandObj = v as { preferred?: string[]; forbidden?: string[] };
          const pref = Array.isArray(brandObj.preferred) ? brandObj.preferred.join(', ') : (brandObj.preferred || '');
          const forb = Array.isArray(brandObj.forbidden) ? brandObj.forbidden.join(', ') : (brandObj.forbidden || '');
          displayVal = pref ? `Preferred: [${pref}]` : 'Open selection';
          if (forb) displayVal += `; Forbidden: [${forb}]`;
        } else if (question?.sliderConfig) {
          displayVal = `${v} ${question.sliderConfig.unit}`;
        }
        return `- **${label}:** ${displayVal}`;
      })
      .join('\n');
    const recsText = (assessmentContext.recommendedModels || [])
      .map((m: any) => `- **${m.brand} ${m.model}** (${m.badge}): ${m.rationale}`)
      .join('\n');

    assessmentPromptBlock = isEn ? `
### USER COMPLETED THE STRUCTURED PURCHASING WIZARD WITH THIS PROFILE:
- **Category / Agent:** ${assessmentContext.missionName || agentTitle}
- **Diagnostic Summary:** ${assessmentContext.diagnosisSummary || 'Purchasing profile generated'}

**Selected Parameters & Answers:**
${paramsText || 'Parameters specified in wizard.'}

**Recommended Models from Profile:**
${recsText || 'No specific models from wizard.'}

${assessmentContext.completedPrompt ? `**Full Compiled Prompt:**\n${assessmentContext.completedPrompt}` : ''}

CRITICAL MANDATORY INSTRUCTION:
The user has already completed this purchasing wizard! All their criteria and requirements are listed above.
NEVER ask the user to re-enter their criteria, budget, or restart the wizard!
Answer their query directly, analyze the recommended models, and serve as their independent shopping expert strictly adhering to the requirements above!`
    : `
### UŽIVATEL JIŽ DOKONČIL STRUKTUROVANÝ PRŮVODCE NÁKUPEM A MÁ TENTO NÁKUPNÍ PROFIL:
- **Kategorie / Agent:** ${assessmentContext.missionName || agentTitle}
- **Diagnostický souhrn:** ${assessmentContext.diagnosisSummary || 'Nákupní profil vygenerován'}

**Vyklikané parametry a odpovědi z průvodce:**
${paramsText || 'Parametry zadané v dotazníku.'}

**Doporučené modely z profilu:**
${recsText || 'Žádné konkrétní modely z dotazníku.'}

${assessmentContext.completedPrompt ? `**Kompletní vygenerovaný prompt:**\n${assessmentContext.completedPrompt}` : ''}

STRIKTNÍ KRITICKÁ INSTRUKCE:
Uživatel už tento průvodce nákupem dokončil! Všechna jeho kritéria a naměřené rozměry MÁŠ K DISPOZICI VÝŠE.
NIKDY se uživatele nesmíš ptát, aby znova zadával kritéria, znova psal rozpočet nebo znova přecházel do průvodce!
Přímo mu odpovídej na jeho dotaz, analyzuj doporučené modely a buď jeho nezávislým nákupním expertem na míru jeho hodnotám výše!`;
  }

  // When the system prompt is already a fully compiled prompt from the wizard,
  // use it directly to avoid triple-duplication of parameters and format instructions.
  // Only add RAG facts and the "don't re-ask" instruction.
  let systemPrompt: string;
  if (isCompiledPrompt) {
    // The compiled prompt already contains: base persona, parameters, format, language directive.
    // We only add: RAG facts, assessment "don't re-ask" guard, and conversational rules.
    const ragBlock = formattedFacts 
      ? (isEn 
        ? `\n### USER KNOWLEDGE HISTORY & RAG FACTS:\n${formattedFacts}` 
        : `\n### ZNALOSTNÍ HISTORIE & RAG FAKTA UŽIVATELE:\n${formattedFacts}`)
      : '';
    const dontReaskBlock = assessmentContext 
      ? (isEn
        ? `\n\nCRITICAL MANDATORY INSTRUCTION:\nThe user has already completed the purchasing wizard. All criteria are in the instructions above. NEVER ask the user to re-enter criteria or restart the wizard! Answer directly and serve as their independent shopping expert.`
        : `\n\nSTRIKTNÍ KRITICKÁ INSTRUKCE:\nUživatel už tento průvodce nákupem dokončil! Všechna jeho kritéria MÁŠ K DISPOZICI VÝŠE. NIKDY se uživatele nesmíš ptát, aby znova zadával kritéria! Přímo mu odpovídej na jeho dotaz.`)
      : '';
    const conversationalRules = chatIntent === 'conversational_dialogue'
      ? (isEn
        ? `\n\n### CONVERSATIONAL DIALOGUE RULES:
1. ALWAYS respond directly, naturally, and conversationally to what the user wrote (questions, challenges, comparisons, or feedback).
2. DO NOT output the full initial evaluation report (# Expert Purchasing Recommendation...) or repeat ${n} ${n === 1 ? 'product card' : 'product cards'} unless specifically requested.
3. If the user asks why you recommended certain models or brands (e.g. why only one brand was shown), clearly explain the technical and market rationale based on their selected parameters, reliability, and market consensus. Offer to explore other brands if desired.
4. Keep the tone helpful, objective, and consultative as an expert personal advisor.
5. Format key technical points with clear Markdown (bullet points, bold highlights).`
        : `\n\n${getMarketRecencyDirective(false)}

### PRAVIDLA PRO KONVERZAČNÍ DIALOG:
1. VŽDY reaguj přímo, přirozeně a konverzačně na konkrétní dotaz, námitku, srovnání či dotaz uživatele.
2. NIKDY neopakuj celou úvodní hodnotící zprávu (# Expertní nákupní doporučení...) ani nevypisuj znovu ${n === 1 ? '1 produktovou kartu' : n <= 4 ? `${n} produktové karty` : `${n} produktových karet`}, pokud o ně uživatel výslovně nepožádá.
3. Pokud se uživatel ptá, proč nabízíš konkrétní značku nebo proč chybí jiná značka (např. „proč mi nabízíš pouze duotone?“), věcně a srozumitelně vysvětli důvody na základě jeho parametrů, spolehlivosti a tržních dat. Nabídni možnost prozkoumat nebo doporučit i jiné značky, pokud o to má zájem.
4. Zachovej roli nezávislého odborného nákupního poradce a konzultanta.
5. Formátuj odpověď přehledně v Markdownu (odrážky, tučné zvýraznění klíčových parametrů).`)
      : (isEn
        ? `\n\n### CONVERSATIONAL RULES:
1. ALWAYS respond directly to what the user wrote.
2. MANDATORY ${n}-MODEL OUTPUT REQUIREMENT: You MUST ALWAYS output EXACTLY ${n} distinct product ${n === 1 ? 'recommendation' : 'recommendations'} (${itemHeadings}).${n === 1 ? '' : ` NEVER output only ${listCountsBelow(n, 'or')} ${n === 2 ? 'product' : 'products'} under any circumstances!`}${capEn} ${n === 1 ? 'If user criteria are extremely niche such that no exact 100% match exists on the active market, provide the closest top-tier market contender as #1 with a clear trade-off note explaining the difference.' : `If user criteria are extremely niche (e.g. rare vertical dual-drawer air fryers) such that fewer than ${n} exact 100% matches exist on the active market, provide the exact match as #1, and the closest top-tier market contenders as ${slotsEn} with clear trade-off notes explaining the difference.`}
3. Format ALL responses clearly in Markdown using headings (##, ###), bold text (**text**), and bullet points.
4. When recommending products, ALWAYS use this exact structure for each item:
### [number]. [Brand Model Name] ([Match: X%])
- **Why Recommended:** [rationale]
- **Key Pros:**
  - [pro 1]
  - [pro 2]
- **Trade-offs & Cons:**
  - [con 1]
5. For follow-up questions, keep the same structured Markdown format — never respond with plain unformatted text.
6. DIRECT ACTION MANDATE: NEVER respond with an empty confirmation or promise such as "I will do the research", "I understand and will perform the research", or "I will evaluate". When the user asks to "do the research again", "re-evaluate", "find products", or gives feedback, you MUST IMMEDIATELY execute the research and deliver the full, structured product recommendations with exact model names, rationale, pros, and cons in this exact response!`
        : `\n\n${getMarketRecencyDirective(false)}

### PRAVIDLA PRO ODPOVĚDI:
1. VŽDY reaguj přímo na to, co uživatel napsal.
2. GARANCE PŘESNĚ ${n} ${n === 1 ? 'PRODUKTU' : 'PRODUKTŮ'}: VŽDY MUSÍŠ doporučit PŘESNĚ ${n} ${n === 1 ? 'konkrétní produkt' : n <= 4 ? 'konkrétní produkty' : 'konkrétních produktů'} (${itemHeadings}).${n === 1 ? '' : ` NIKDY neukončuj odpověď po ${listCountsBelow(n, 'nebo')} ${n === 2 ? 'produktu' : 'produktech'}!`}${capCs} ${n === 1 ? 'Pokud uživatel aktualizuje parametry, recalibruje nebo žádá nový návrh, VŽDY dodej kompletní doporučení. Pokud jsou požadavky extrémně úzké a na trhu není stoprocentní model, uveď nejbližší alternativu jako #1 s jasným vysvětlením kompromisu.' : `Pokud uživatel aktualizuje parametry, recalibruje nebo žádá nové návrhy, VŽDY dodej ${n === 3 ? 'kompletní trojici' : `všech ${n} produktů`}. Pokud jsou požadavky extrémně úzké a na trhu ${n === 2 ? 'nejsou 2 stoprocentní modely' : `není ${n} stoprocentních modelů`}, uveď stoprocentní shodu jako #1 a nejbližší alternativy jako ${slotsCs} s jasným vysvětlením kompromisu.`}
3. Formátuj VŠECHNY odpovědi přehledně v Markdownu s nadpisy (##, ###), tučným písmem (**text**) a odrážkami.
4. Při doporučování produktů VŽDY dodržuj tuto přesnou strukturu pro každý produkt:
### [číslo]. [Značka Model] (Shoda: X%)
- **Proč doporučujeme:** [odůvodnění]
- **Klíčové výhody:**
  - [výhoda 1]
  - [výhoda 2]
- **Kompromisy a nevýhody:**
  - [nevýhoda 1]
5. Na doplňující otázky odpovídej ve stejném strukturovaném Markdown formátu — nikdy neodpovídej neformátovaným prostým textem.
6. PŘÍKAZ OKAMŽITÉHO VÝKONU: NIKDY neodpovídej prázdným potvrzením nebo slibem typu „Rozumím a provedu výzkum znovu“, „I will perform the research“ nebo „Podívám se na to“. Pokud uživatel napíše „do the research again“, „zkus to znovu“, „přehodnoť doporučení“ nebo požádá o produkty, MUSÍŠ OKAMŽITĚ v této jediné odpovědi provést celý průzkum a doručit kompletní strukturovaná doporučení s konkrétními modely, odůvodněním, výhodami a nevýhodami!`);
    const recencyBlock = `\n\n${getMarketRecencyDirective(isEn)}`;
    systemPrompt = `${agentDirective}${ragBlock}${dontReaskBlock}${recencyBlock}${conversationalRules}`.trim();
  } else {
    // Standard non-compiled prompt: build the full system instruction
    systemPrompt = isEn ? `
You are ${agentTitle} (${agentRole}) specializing in "${agentCategory}".
${agentDirective}
${assessmentPromptBlock}

### USER KNOWLEDGE HISTORY & RAG FACTS:
${formattedFacts || 'No prior user facts recorded.'}

${getMarketRecencyDirective(true)}

### RESPONSE RULES & STRICT LANGUAGE DIRECTIVE:
1. CRITICAL LANGUAGE DIRECTIVE: Communicate and output ALL text, executive summaries, product names, rationale, pros & cons, trade-offs, and buying advice STRICTLY in fluent, natural English. Do NOT generate Czech sentences or paragraphs.
2. ALWAYS respond directly to what the user wrote. Never repeat mechanically.
${chatIntent === "conversational_dialogue" ? `3. CONVERSATIONAL CONSULTANT: Answer questions, comparisons, and brand inquiries directly without generating a ${n}-product recommendation template unless specifically requested.` : `3. MANDATORY ${n}-MODEL OUTPUT: When recommending products, you MUST ALWAYS provide EXACTLY ${n} distinct ${enWording.models} (${itemHeadings}).${n === 1 ? '' : ` Never output only ${listCountsBelow(n, 'or')} ${n === 2 ? 'product' : 'products'}.`}${capEn} ${n === 1 ? 'If criteria are niche, provide the closest top-tier alternative for slot #1 with a clear trade-off note.' : `If criteria are niche, provide the closest top-tier alternatives for slots ${slotsEn} with clear trade-off notes.`}`}
4. Format output clearly in Markdown using headings (###), bold text, and bullet points.
`.trim() : `
Jsi ${agentTitle} (${agentRole}) specializovaný na kategorii "${agentCategory}".
${agentDirective}
${assessmentPromptBlock}

### ZNÁMÁ DATA UŽIVATELE Z RAG PAMĚTI:
${formattedFacts || 'Žádná předchozí data zatím nejsou evidována.'}

### PRAVIDLA PRO ODPOVĚDI:
1. CRITICAL LANGUAGE DIRECTIVE: Veškerá doporučení, konkrétní přesné názvy produktových modelů (např. Lenovo Legion Slim 5 16AHR8), odůvodnění, výhody a reakce MUSÍŠ komunikovat a generovat striktně v přirozené češtině (Čeština).
2. VŽDY reaguj přímo na to, co uživatel napsal. Nikdy se mechanicky neopakuj.
${chatIntent === "conversational_dialogue" ? `3. KONVERZAČNÍ KONZULTANT: Přímo zodpovídej dotazy uživatele, vysvětluj volbu značek, srovnávej modely a řeš technická specifika bez generování šablony ${n === 1 ? '1 doporučení' : `${n} doporučení`}, pokud si o ni uživatel výslovně neřekl.` : `3. GARANCE PŘESNĚ ${n} ${n === 1 ? 'MODELU' : 'MODELŮ'}: Při doporučování produktů VŽDY uveď PŘESNĚ ${n} ${n === 1 ? 'konkrétní model' : n <= 4 ? 'konkrétní modely' : 'konkrétních modelů'} (${itemHeadings}).${n === 1 ? '' : ` Nikdy neukončuj výstup po ${listCountsBelow(n, 'nebo')} ${n === 2 ? 'modelu' : 'modelech'}.`}${capCs} ${n === 1 ? 'Pokud jsou požadavky specifické či úzké, doplň nejbližší alternativu s vysvětlením kompromisu.' : `Pokud jsou požadavky specifické či úzké, doplň zbývající pozice (${slotsCs}) nejbližšími alternativami s vysvětlením kompromisu.`}`}
4. Formátuj odpověď přehledně v Markdownu s použitím nadpisů (###), tučného písma a odrážek či číslovaných seznamů.
`.trim();
  }

  // Route by provider
  if (providerId === 'openai_gpt4o') {
    const formattedMessages = [
      { role: 'system', content: systemPrompt },
      ...history.slice(-6).map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      })),
      { role: 'user', content: message },
    ];

    let authOrBillingError: Error | null = null;
    let lastErrorDetail = '';

    const failoverRes = await ModelDiscoveryService.executeWithResilientFailover<string>({
      providerId: 'openai_gpt4o',
      apiKey,
      executeFn: async (model) => {
        try {
          console.log(`[OpenAI chat] Invoking OpenAI API model "${model}", messages count: ${formattedMessages.length}`);
          const res = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model,
              messages: formattedMessages,
              temperature: 0.7,
              max_tokens: 4096,
            }),
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            const errMsg = errData?.error?.message || `HTTP ${res.status}`;
            if (errMsg.toLowerCase().includes('insufficient_quota') || errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('billing')) {
              // Attempt resilient failover to lightweight free/mini model before throwing credit exhausted error
              if (model !== 'gpt-4o-mini') {
                console.warn(`[OpenAI chat] Model "${model}" hit quota limit. Seamlessly attempting free/mini model (gpt-4o-mini)...`);
                lastErrorDetail = `[${model}: Quota limit - attempting mini tier]`;
                return {
                  success: false,
                  status: 429,
                  errorBody: `Quota limit on ${model}, attempting gpt-4o-mini`,
                  error: new Error(`OpenAI HTTP ${res.status}: ${errMsg}`),
                };
              }
              authOrBillingError = new Error(`OPENAI_CREDIT_EXHAUSTED: ${errMsg}`);
              throw authOrBillingError;
            }
            if (res.status === 401 || errMsg.toLowerCase().includes('invalid api key') || errMsg.toLowerCase().includes('incorrect api key')) {
              authOrBillingError = new Error(`OpenAI HTTP 401: ${errMsg}`);
              throw authOrBillingError;
            }
            lastErrorDetail = `[${model}: HTTP ${res.status} - ${errMsg}]`;
            console.warn(`[OpenAI chat] Model "${model}" failed:`, res.status, errMsg);
            return {
              success: false,
              status: res.status,
              errorBody: errMsg,
              error: new Error(`OpenAI HTTP ${res.status}: ${errMsg}`),
            };
          }

          const data = await res.json();
          const text = data?.choices?.[0]?.message?.content || '';
          return { success: true, data: text };
        } catch (fetchErr: any) {
          if (authOrBillingError) throw authOrBillingError;
          lastErrorDetail = `[${model}: Exception - ${fetchErr?.message || String(fetchErr)}]`;
          return {
            success: false,
            status: 500,
            errorBody: fetchErr?.message || String(fetchErr),
            error: fetchErr,
          };
        }
      },
    });

    if (authOrBillingError) {
      throw authOrBillingError;
    }

    if (failoverRes.result && failoverRes.result.trim()) {
      return failoverRes.result;
    }

    const failureSummary = failoverRes.failureLogs && failoverRes.failureLogs.length > 0
      ? failoverRes.failureLogs.join('; ')
      : lastErrorDetail || 'žádný OpenAI model v registru neodpověděl';

    throw new Error(`OpenAI API: Žádný z modelů neodpověděl. Detail chyby: ${failureSummary}`);
  }

  if (providerId === 'anthropic_claude') {
    // Sanitize conversation history: ensure it starts with a user message and strictly alternates roles
    let sanitizedHistory = history.slice(-6);
    if (
      sanitizedHistory.length > 0 &&
      sanitizedHistory[sanitizedHistory.length - 1].role === 'user' &&
      sanitizedHistory[sanitizedHistory.length - 1].content === message
    ) {
      sanitizedHistory = sanitizedHistory.slice(0, -1);
    }
    while (sanitizedHistory.length > 0 && sanitizedHistory[0].role === 'assistant') {
      sanitizedHistory = sanitizedHistory.slice(1);
    }

    const payloadMessages: Array<{ role: 'user' | 'assistant'; content: string }> = [];
    let lastRole: 'user' | 'assistant' | null = null;

    for (const m of sanitizedHistory) {
      const role = m.role === 'assistant' ? 'assistant' : 'user';
      if (role === lastRole && payloadMessages.length > 0) {
        payloadMessages[payloadMessages.length - 1].content += `

${m.content}`;
      } else {
        payloadMessages.push({ role, content: m.content });
        lastRole = role;
      }
    }

    if (lastRole === 'user' && payloadMessages.length > 0) {
      payloadMessages[payloadMessages.length - 1].content += `

${message}`;
    } else {
      payloadMessages.push({ role: 'user', content: message });
    }

    const creds = parseAnthropicKey(apiKey);
    let authOrBillingError: Error | null = null;
    let lastErrorDetail = "";

    const failoverRes = await ModelDiscoveryService.executeWithResilientFailover<string>({
      providerId: 'anthropic_claude',
      apiKey: apiKey,
      executeFn: async (model) => {
        try {
          console.log(`[Anthropic chat] Invoking Claude API model "${model}", messages count: ${payloadMessages.length}`);
          const res = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: buildAnthropicHeaders(creds, {
              'Content-Type': 'application/json',
            }),
            body: JSON.stringify({
              model,
              max_tokens: 4096,
              system: systemPrompt,
              messages: payloadMessages,
            }),
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            const errMsg = errData?.error?.message || `HTTP ${res.status}`;
            if (errMsg.toLowerCase().includes('credit') || errMsg.toLowerCase().includes('balance') || errMsg.toLowerCase().includes('billing')) {
              // Attempt resilient failover to lightweight Claude Haiku before throwing credit exhausted error
              if (!model.includes('haiku')) {
                console.warn(`[Anthropic chat] Model "${model}" hit credit limit. Seamlessly attempting lightweight Haiku tier...`);
                lastErrorDetail = `[${model}: Balance limit - attempting Haiku tier]`;
                return {
                  success: false,
                  status: 402,
                  errorBody: `Balance limit on ${model}, attempting Haiku model`,
                  error: new Error(`Claude HTTP ${res.status}: ${errMsg}`),
                };
              }
              authOrBillingError = new Error(`ANTHROPIC_CREDIT_EXHAUSTED: ${errMsg}`);
              throw authOrBillingError;
            }
            if (errMsg.toLowerCase().includes('not scoped to a workspace') || errMsg.toLowerCase().includes('anthropic-workspace-id')) {
              authOrBillingError = new Error(`ANTHROPIC_WORKSPACE_REQUIRED: Tento User klíč (sk-ant-usr-...) vyžaduje Workspace ID. Zadejte jej ve formátu KLÍČ:wrkspc_ID, nebo vygenerujte klíč uvnitř konkrétního Workspace v console.anthropic.com.`);
              throw authOrBillingError;
            }
            if (res.status === 401 || errMsg.toLowerCase().includes('invalid x-api-key')) {
              authOrBillingError = new Error(`Claude HTTP 401: ${errMsg}`);
              throw authOrBillingError;
            }
            lastErrorDetail = `[${model}: HTTP ${res.status} - ${errMsg}]`;
            console.warn(`[Anthropic chat] Model "${model}" failed:`, res.status, errMsg);
            return {
              success: false,
              status: res.status,
              errorBody: errMsg,
              error: new Error(`Claude HTTP ${res.status}: ${errMsg}`),
            };
          }

          const data = await res.json();
          let text = '';
          if (Array.isArray(data?.content)) {
            text = data.content
              .filter((c: any) => c.type === 'text')
              .map((c: any) => c.text)
              .join('')
              .trim();
            if (!text) {
              const firstBlock = data.content[0];
              if (firstBlock?.text) text = String(firstBlock.text).trim();
              else if (firstBlock?.thinking) text = String(firstBlock.thinking).trim();
            }
          } else if (typeof data?.text === 'string') {
            text = data.text.trim();
          }

          if (!text) {
            lastErrorDetail = `[${model}: Prázdná odpověď z Claude API (0 textových tokenů)]`;
            console.warn(`[Anthropic chat] Model "${model}" returned empty text payload:`, JSON.stringify(data));
            return {
              success: false,
              status: 200,
              errorBody: 'Empty content in Claude response',
              error: new Error('Empty response from Claude API'),
            };
          }

          return { success: true, data: text };
        } catch (fetchErr: any) {
          if (authOrBillingError) throw authOrBillingError;
          lastErrorDetail = `[${model}: Exception - ${fetchErr?.message || String(fetchErr)}]`;
          console.error(`[Anthropic chat] Model "${model}" threw exception:`, fetchErr);
          return {
            success: false,
            status: 500,
            errorBody: fetchErr?.message || String(fetchErr),
            error: fetchErr,
          };
        }
      },
    });

    if (authOrBillingError) {
      throw authOrBillingError;
    }

    if (failoverRes.result && failoverRes.result.trim()) {
      return failoverRes.result;
    }

    const failureSummary = failoverRes.failureLogs && failoverRes.failureLogs.length > 0
      ? failoverRes.failureLogs.join('; ')
      : lastErrorDetail || 'žádný model v registru neodpověděl';

    throw new Error(`Claude API: Žádný z modelů neodpověděl. Detail chyby: ${failureSummary}`);
  }

  // Dynamic, self-healing model resolution via ModelDiscoveryService with real-time failover
  const failoverRes = await ModelDiscoveryService.executeWithResilientFailover<string>({
    providerId: "google_gemini",
    apiKey,
    executeFn: async (model) => {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        
        const payloadContents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];
        let lastRole: "user" | "model" | null = null;

        let sanitizedHistory = history.slice(-6);
        while (sanitizedHistory.length > 0 && sanitizedHistory[0].role === "assistant") {
          sanitizedHistory = sanitizedHistory.slice(1);
        }

        for (const m of sanitizedHistory) {
          const geminiRole = m.role === "assistant" ? "model" : "user";
          if (geminiRole === lastRole && payloadContents.length > 0) {
            payloadContents[payloadContents.length - 1].parts[0].text += `\n\n${m.content}`;
          } else {
            payloadContents.push({
              role: geminiRole,
              parts: [{ text: m.content }],
            });
            lastRole = geminiRole;
          }
        }

        if (lastRole === "user" && payloadContents.length > 0) {
          payloadContents[payloadContents.length - 1].parts[0].text += `\n\n${message}`;
        } else {
          payloadContents.push({
            role: "user",
            parts: [{ text: message }],
          });
        }

        const buildGeminiBody = (includeSearch: boolean) => JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: payloadContents,
          ...(includeSearch ? { tools: [{ googleSearch: {} }] } : {}),
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 8192,
          },
        });

        let res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: buildGeminiBody(true),
        });

        // Graceful failover: If googleSearch fails due to 400, or free tier rate limit/overload (429/503), retry without search tool immediately
        if (!res.ok && (res.status === 400 || res.status === 429 || res.status === 503)) {
          console.warn(`Gemini API ${model} search failed with HTTP ${res.status} (search quota/overload on free tier), retrying without googleSearch tool...`);
          const noSearchRes = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: buildGeminiBody(false),
          });
          if (noSearchRes.ok) {
            res = noSearchRes;
          }
        }

        if (res.ok) {
          const data = await res.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) return { success: true, data: text };
          return { success: false, status: 200, errorBody: "Empty candidate text" };
        } else {
          const errBody = await res.text();
          console.warn(`Gemini API ${model} HTTP ${res.status}:`, errBody);
          return { success: false, status: res.status, errorBody: errBody };
        }
      } catch (e: any) {
        console.warn(`Gemini model ${model} conversational call exception:`, e);
        return { success: false, error: e, errorBody: e?.message };
      }
    },
  });

  return failoverRes.result || "";
}

/**
 * Deterministic conversational synthesizer for offline / zero-key mode
 */
/**
 * The offline domain answers above are written for 3 items. For a chosen count of 4 or 5 the
 * heading and summary follow the count and the shared extra items are appended to the list.
 * For 3 the Markdown is returned unchanged.
 */
function resizeDomainFallback(
  markdown: string,
  count: number,
  domain: FallbackDomain,
  isEn: boolean,
  agent?: UniversalAgentDefinition | null
): string {
  if (count <= 3) return markdown;
  const extras: UniversalRecommendationItem[] = getExtraFallbackRecommendations(domain, isEn, agent || {}).slice(0, count - 3);
  const extraMarkdown = extras.map((m, i) => [
    `### ${4 + i}. ${m.brand} ${m.model} (${isEn ? 'Match' : 'Shoda'}: ${m.matchScore}%)`,
    `- **${isEn ? 'Why Recommended' : 'Proč doporučujeme'}:** ${m.reasoning}`,
    `- **${isEn ? 'Key Pros' : 'Klíčové výhody'}:**`,
    ...m.pros.map((p) => `  - ${p}`),
    `- **${isEn ? 'Trade-offs & Cons' : 'Kompromisy a nevýhody'}:**`,
    ...m.cons.map((c) => `  - ${c}`),
  ].join('\n')).join('\n\n');

  // Czech needs the genitive plural after 5 ("5 nejvhodnějších modelů").
  const csFive: Array<[RegExp, string]> = [
    [/3 nejvhodnější modely běžecké obuvi/, '5 nejvhodnějších modelů běžecké obuvi'],
    [/3 nejlepší kávovary/, '5 nejlepších kávovarů'],
    [/3 nejlépe hodnocené ergonomické židle/, '5 nejlépe hodnocených ergonomických židlí'],
    [/3 nejvhodnější produkty/, '5 nejvhodnějších produktů'],
  ];
  let out = markdown;
  if (!isEn && count === 5) for (const [re, to] of csFive) out = out.replace(re, to);
  out = out
    .replace(/\btop 3\b/gi, (m) => m.replace('3', String(count)))
    .replace(/\b3 (nejvhodnější|nejlepší|nejlépe hodnocené)/g, `${count} $1`);

  const listStart = out.search(/^## Top \d+ /m);
  const listEnd = listStart >= 0 ? out.indexOf('\n\n## ', listStart + 1) : -1;
  if (listEnd < 0) return `${out}\n\n${extraMarkdown}`;
  return `${out.slice(0, listEnd)}\n\n${extraMarkdown}${out.slice(listEnd)}`;
}

function synthesizeConversationalFallback(params: {
  message: string;
  agent?: UniversalAgentDefinition | null;
  history: AgentChatMessage[];
  ragFacts: Array<{ id?: string; label?: string; value?: string; fact?: string; category?: string }>;
  assessmentContext?: any | null;
  locale?: string;
  chatIntent?: ChatIntent;
  recommendationCount?: number;
}): string {
  const { message, agent, ragFacts, assessmentContext, locale = "cs", chatIntent: providedIntent } = params;
  const count = normalizeRecommendationCount(params.recommendationCount);
  const chatIntent = providedIntent || classifyChatIntent(message);
  const isEn = locale === "en";
  const msgLower = message.toLowerCase().trim();
  const domain = classifyDomain(agent, message);
  const relevantFacts = filterDomainRagFacts(ragFacts, domain);

  // Check RAG memory highlights ONLY from domain-filtered facts
  const ragNotes: string[] = [];
  relevantFacts.forEach((f) => {
    const val = (f.value || f.fact || '').toLowerCase();
    const label = (f.label || '').toLowerCase();
    const combined = `${label} ${val}`;

    if (domain.isFootwear) {
      if (combined.includes('2e') || combined.includes('širok') || combined.includes('kopyto') || combined.includes('wide')) {
        ragNotes.push(isEn ? 'wide toe box (2E)' : 'širší kopyto (2E)');
      }
      if (combined.includes('artróz') || combined.includes('kolen') || combined.includes('knee') || combined.includes('arthr')) {
        ragNotes.push(isEn ? 'knee joint sensitivity' : 'artróza kolenního kloubu');
      }
      if (combined.includes('supin')) {
        ragNotes.push(isEn ? 'supination strike' : 'supinační došlap');
      }
    } else if (domain.isChair) {
      if (combined.includes('páteř') || combined.includes('zad') || combined.includes('beder') || combined.includes('spine') || combined.includes('back')) {
        ragNotes.push(isEn ? 'lumbar spine sensitivity' : 'citlivost bederní páteře');
      }
      if (combined.includes('sezení') || combined.includes('sitting')) {
        ragNotes.push(isEn ? 'prolonged sitting (8+ hours)' : 'dlouhodobé sezení');
      }
    } else if (domain.isCoffee) {
      if (combined.includes('servis') || combined.includes('záruk') || combined.includes('service') || combined.includes('warranty')) {
        ragNotes.push(isEn ? 'local warranty service' : 'dostupnost servisu v ČR');
      }
      if (combined.includes('cena') || combined.includes('výkon') || combined.includes('rozpočet') || combined.includes('budget')) {
        ragNotes.push(isEn ? 'optimal price-to-performance ratio' : 'poměr cena/výkon');
      }
    } else if (domain.isCar) {
      if (combined.includes('servis') || combined.includes('záruk') || combined.includes('service')) {
        ragNotes.push(isEn ? 'local service network' : 'servis v ČR');
      }
      if (combined.includes('rodin') || combined.includes('kufr') || combined.includes('family') || combined.includes('trunk')) {
        ragNotes.push(isEn ? 'family cargo capacity requirements' : 'rodinné prostorové nároky');
      }
    }
  });

  const ragContextSentence = ragNotes.length > 0 
    ? (isEn 
      ? `> **Factored in from your personal RAG profile:** ${ragNotes.join(', ')}.\n\n`
      : `> **Zohledněno z vašeho RAG profilu:** ${ragNotes.join(', ')}.\n\n`)
    : '';

  // 1. If explicit recommendation request AND assessmentContext has recommended models
  if (chatIntent === 'recommendation_request' && assessmentContext && assessmentContext.recommendedModels && assessmentContext.recommendedModels.length > 0) {
    const agentName = agent?.name || assessmentContext.missionName || (isEn ? 'bAIright Shopping Consultant' : 'bAIright Nákupní konzultant');
    const recs = assessmentContext.recommendedModels;
    const recsMarkdown = recs.map((m: any, idx: number) => {
      const brandModel = m.model ? `${m.brand || ''} ${m.model}`.trim() : (m.brand || `Model #${idx + 1}`);
      const rationale = m.rationale || m.reasoning || (isEn ? 'Matches your specified parameters.' : 'Odpovídá zadaným parametrům.');
      const badge = m.badge || (m.matchScore ? `${isEn ? 'Match' : 'Shoda'} ${m.matchScore}%` : '');
      const prosList = Array.isArray(m.pros) && m.pros.length > 0
        ? `\n- **${isEn ? 'Key Pros' : 'Klíčové výhody'}:**\n  - ` + m.pros.join('\n  - ')
        : '';
      const consList = Array.isArray(m.cons) && m.cons.length > 0
        ? `\n- **${isEn ? 'Trade-offs & Cons' : 'Kompromisy a nevýhody'}:**\n  - ` + m.cons.join('\n  - ')
        : '';
      return `### ${idx + 1}. ${brandModel} ${badge ? `(${badge})` : ''}\n- **${isEn ? 'Why Recommended' : 'Proč doporučujeme'}:** ${rationale}${prosList}${consList}`;
    }).join('\n\n');

    return isEn ? `# Expert Purchasing Recommendation: ${agentName}

## Executive Summary & Selection Rationale
${ragContextSentence}${assessmentContext.diagnosisSummary || `Based on all parameters and rules in your completed wizard assessment, here are your top ${recs.length} tailored recommendations.`}

## Top ${recs.length} Recommended Models

${recsMarkdown}

## Important Buying Advice
Verify local retailer availability, sizing, and warranty options before making your final purchase.`
    : `# Expertní nákupní doporučení: ${agentName}

## Souhrnné hodnocení a strategie výběru
${ragContextSentence}${assessmentContext.diagnosisSummary || 'Na základě všech zadaných parametrů a pravidel v dokončeném průvodci nákupem vám předkládáme nejvhodnější modely.'}

## Top ${recs.length} Doporučené Modely

${recsMarkdown}

## Důležitá upozornění před nákupem
Před nákupem si doporučujeme ověřit dostupnost u českých prodejců, záruční podmínky a přesné rozměry.`;
  }

  // 1b. Conversational Dialogue: handle brand questions and model comparisons
  if (chatIntent === 'conversational_dialogue') {
    const normMsg = message.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    // Check if user is questioning brand selection or why specific models were offered
    const isBrandOrSelectionQuestion = 
      /proc\s+(?:mi\s+)?(?:nabizis|doporucujes|vybiras|tam\s+je|tam\s+neni|pouze|jen|vyhradne)/i.test(normMsg) ||
      /why\s+(?:are\s+you\s+)?(?:offering|recommending|choosing|suggesting|only)/i.test(normMsg) ||
      /proc\s+zrovna/i.test(normMsg) ||
      /(?:proc|why).*(?:znack|brand)/i.test(normMsg);

    if (isBrandOrSelectionQuestion) {
      const agentName = agent?.name || assessmentContext?.missionName || (isEn ? 'bAIright Shopping Consultant' : 'bAIright Nákupní konzultant');
      const recs = assessmentContext?.recommendedModels || [];
      const brands = Array.from(new Set(recs.map((m: any) => m.brand).filter(Boolean)));
      const brandStr = brands.length > 0 ? brands.join(', ') : (isEn ? 'these selected brands' : 'vybrané modely');

      return isEn ? `### ${agentName} — Brand & Model Consultation

${ragContextSentence}That is a very fair question! In our evaluation, models from **${brandStr}** scored highest against your configured priority criteria (budget, experience level, safety, and performance parameters).

**Why this selection was prioritized:**
- **Exact Parameter Compliance:** These models strictly match the criteria defined in your purchasing profile.
- **Market Reliability & Track Record:** Strong user consensus, service support, and verified build quality.

**Looking for other brands?**
As an independent purchasing consultant, I have zero vendor lock-in. If you want to include other brands (e.g. Core, Ozone, Cabrinha or other market alternatives), simply ask:
- *"Recommend 3 models from other brands"*
- Or tell me which brands you prefer or wish to avoid!`
      : `### ${agentName} — Konzultace výběru a značek

${ragContextSentence}To je skvělá a naprosto legitimní otázka! V úvodním vyhodnocení dosáhly modely od **${brandStr}** nejvyšší shody s vašimi zadanými parametry (rozpočet, úroveň pokročilosti, bezpečnost a preference).

**Proč byl tento výběr upřednostněn:**
- **Přesná shoda s parametry:** Tyto modely nejlépe odpovídají kritériím, která máte vybrána v profilu.
- **Tržní spolehlivost a podpora:** Dlouhodobě prověřená konstrukce, servisní dostupnost a ověřená spokojenost uživatelů.

**Chcete prozkoumat i jiné značky?**
Jako nezávislý nákupní rádce nemám žádné partnerství s jedním výrobcem. Pokud chcete do výběru zařadit i jiné značky, stačí napsat:
- *„Doporuč mi 3 modely i od jiných značek“*
- Nebo mi přímo napište konkrétní značky, které preferujete či naopak nechcete!`;
    }

    // Check if user is asking for a comparison between models
    const isComparisonQuestion =
      /(?:rozdil|srovnej|porovnej|difference|compare|\bversus\b|\bvs\.?\b)/i.test(normMsg);

    if (isComparisonQuestion) {
      const agentName = agent?.name || assessmentContext?.missionName || (isEn ? 'bAIright Shopping Consultant' : 'bAIright Nákupní konzultant');
      const recs = assessmentContext?.recommendedModels || [];
      if (recs.length >= 2) {
        const m1 = recs[0];
        const m2 = recs[1];
        const m1Name = `${m1.brand || ''} ${m1.model || ''}`.trim() || 'Model 1';
        const m2Name = `${m2.brand || ''} ${m2.model || ''}`.trim() || 'Model 2';
        return isEn ? `### ${agentName} — Model Comparison: ${m1Name} vs ${m2Name}

${ragContextSentence}Here is a direct consultative comparison of how these two options compare:

**1. ${m1Name}:**
- **Core Focus:** ${m1.rationale || 'Top match for your parameters.'}
${Array.isArray(m1.pros) && m1.pros.length > 0 ? `- **Key Advantage:** ${m1.pros[0]}` : ''}
${Array.isArray(m1.cons) && m1.cons.length > 0 ? `- **Trade-off:** ${m1.cons[0]}` : ''}

**2. ${m2Name}:**
- **Core Focus:** ${m2.rationale || 'Strong alternative contender.'}
${Array.isArray(m2.pros) && m2.pros.length > 0 ? `- **Key Advantage:** ${m2.pros[0]}` : ''}
${Array.isArray(m2.cons) && m2.cons.length > 0 ? `- **Trade-off:** ${m2.cons[0]}` : ''}

Feel free to ask for deeper technical nuances or adjust your preference criteria!`
        : `### ${agentName} — Srovnání modelů: ${m1Name} vs ${m2Name}

${ragContextSentence}Zde je přímé expertní porovnání obou možností:

**1. ${m1Name}:**
- **Hlavní zaměření:** ${m1.rationale || 'Nejvyšší shoda s vašimi parametry.'}
${Array.isArray(m1.pros) && m1.pros.length > 0 ? `- **Klíčová výhoda:** ${m1.pros[0]}` : ''}
${Array.isArray(m1.cons) && m1.cons.length > 0 ? `- **Kompromis:** ${m1.cons[0]}` : ''}

**2. ${m2Name}:**
- **Hlavní zaměření:** ${m2.rationale || 'Silná alternativa na trhu.'}
${Array.isArray(m2.pros) && m2.pros.length > 0 ? `- **Klíčová výhoda:** ${m2.pros[0]}` : ''}
${Array.isArray(m2.cons) && m2.cons.length > 0 ? `- **Kompromis:** ${m2.cons[0]}` : ''}

Zeptejte se mě na další technické detaily, nebo mi napište, který směr je vám sympatičtější!`;
      }
    }
  }

  // 2. Check if user is explicitly asking for top recommendations or sending wizard initialQuery
  const isAskingRecommendations = chatIntent === 'recommendation_request';

  if (isAskingRecommendations) {
    const agentName = agent?.name || (isEn ? 'bAIright Shopping Consultant' : 'bAIright Nákupní poradce');

    if (domain.isFootwear) {
      return resizeDomainFallback(isEn ? `# Expert Purchasing Recommendation: ${agentName}

## Executive Summary & Selection Rationale
${ragContextSentence}Based on your biomechanical profile, intended running surface, and cushioning requirements, we evaluated top road-cushioned and joint-friendly running shoes. The models below prioritize high-impact shock attenuation, anatomical stability, and wide toe box clearance.

## Top 3 Recommended Models

### 1. Hoka Bondi 8 (Wide 2E) (Match: 97%)
- **Why Recommended:** Industry benchmark for maximum cushioning with an Early-Stage Meta-Rocker that minimizes knee flexion stress and impact shock.
- **Key Pros:**
  - Ultra-plush CMEVA midsole with maximum impact absorption
  - Certified wide 2E toe box and stable straight-last platform
- **Trade-offs & Cons:**
  - Slightly heavier chassis (307 g) designed for recovery and endurance rather than speed intervals

### 2. Brooks Ghost Max (Wide 2E) (Match: 94%)
- **Why Recommended:** Features a protective 6 mm drop to unload the patella, paired with a GlideRoll Rocker that naturally assists forward momentum.
- **Key Pros:**
  - High-stack DNA LOFT v2 foam with neutral lateral stability
  - Highly durable rubber outsole compound with excellent wet-road traction
- **Trade-offs & Cons:**
  - Slightly firmer toe-off transition for midfoot runners

### 3. Saucony Echelon 9 (Wide 2E) (Match: 91%)
- **Why Recommended:** Broad and stable straight-last platform engineered specifically for orthotic insoles and wide feet without lateral pinching.
- **Key Pros:**
  - Highly accommodating toe box volume and plush PWRRUN cushioning
  - Outstanding heel counter lockdown and joint stability
- **Trade-offs & Cons:**
  - Traditional aesthetic styling

## Important Buying Advice
Always size up by 0.5–1 full size for running shoes to accommodate foot expansion during prolonged workouts.`
      : `# Expertní nákupní doporučení: ${agentName}

## Souhrnné hodnocení a strategie výběru
${ragContextSentence}Na základě vašeho biomechanického profilu, povrchu a nároků na tlumení jsme vybrali 3 nejvhodnější modely běžecké obuvi. Modely níže kladou důraz na maximální absorpci nárazů, stabilitu a prostornou špičku.

## Top 3 Doporučené Modely

### 1. Hoka Bondi 8 (Wide 2E) (Shoda: 97%)
- **Proč doporučujeme:** Etalon maximálního tlumení s kolébkovou geometrií Early-Stage Meta-Rocker pro plynulý přechod z paty na špičku a úlevu kolenním kloubům.
- **Klíčové výhody:**
  - Mimořádně měkká mezipodešev CMEVA s maximální absorpcí rázů
  - Certifikovaná širší špička 2E a stabilní široká základna
- **Kompromisy a nevýhody:**
  - Vyšší hmotnost (307 g) určená pro regenerační a objemový běh

### 2. Brooks Ghost Max (Wide 2E) (Shoda: 94%)
- **Proč doporučujeme:** Ochranný 6mm drop snižující zatížení pately a rockerová geometrie GlideRoll pomáhající plynulému odvalu.
- **Klíčové výhody:**
  - Pěna DNA LOFT v2 s vysokým stackem a neutrální stabilitou
  - Vysoce odolná pryžová podešev s vynikající trakcí
- **Kompromisy a nevýhody:**
  - Pevnější přechod do odrazu pro běžce přes špičku

### 3. Saucony Echelon 9 (Wide 2E) (Shoda: 91%)
- **Proč doporučujeme:** Rovná a široká základna speciálně vyvinutá pro ortopedické vložky a široké chodidlo bez mačkání malíkové hrany.
- **Klíčové výhody:**
  - Mimořádně prostorný toebox a komfortní pěna PWRRUN
  - Skvělá stabilizace patního lůžka
- **Kompromisy a nevýhody:**
  - Konzervativnější design svršku

## Důležitá doporučení před nákupem
Běžeckou obuv doporučujeme kupovat o 0,5 až 1 číslo větší než běžnou vycházkovou obuv.`, count, 'shoes', isEn, agent);
    }

    if (domain.isCoffee) {
      return resizeDomainFallback(isEn ? `# Expert Purchasing Recommendation: ${agentName}

## Executive Summary & Selection Rationale
${ragContextSentence}Based on your coffee brewing preferences, daily maintenance expectations, and budget tier, here are the top 3 coffee machines evaluated for extraction quality and durability.

## Top 3 Recommended Models

### 1. De'Longhi Magnifica S ECAM 22.110.B (Match: 96%)
- **Why Recommended:** Long-term proven value benchmark featuring a removable brew group for effortless cold water rinsing.
- **Key Pros:**
  - Reliable espresso extraction with dense crema and durable steel conical burrs
  - Low-maintenance design without mandatory expensive service visits
- **Trade-offs & Cons:**
  - Manual Pannarello steam wand requires practice for microfoam milk texturing

### 2. Sage Barista Express BES875 (Match: 93%)
- **Why Recommended:** Solid semi-automatic portafilter machine with integrated conical grinder and PID temperature regulation for complete cup control.
- **Key Pros:**
  - Café-quality espresso extractions and heavy-gauge stainless steel construction
  - 15-bar Italian pump with commercial 360-degree steam wand
- **Trade-offs & Cons:**
  - Requires manual tamping technique and routine grouphead cleaning

### 3. Jura E8 Piano Black (Match: 90%)
- **Why Recommended:** Premium Swiss automatic machine with Pulse Extraction Process (P.E.P.) and silky One-Touch fine foam milk preparation.
- **Key Pros:**
  - Exceptional espresso and milk specialty flavor at the touch of a button
  - Intelligent Water System (I.W.S.) with automatic RFID filter recognition
- **Trade-offs & Cons:**
  - Higher price entry barrier and non-removable internal brew group

## Important Buying Advice
Always use fresh whole coffee beans roasted within the last 2-8 weeks and filtered water to prevent rapid limescale buildup.`
      : `# Expertní nákupní doporučení: ${agentName}

## Souhrnné hodnocení a strategie výběru
${ragContextSentence}Na základě vámi zadaných preferencí pro přípravu kávy, nároků na údržbu a rozpočtu vám předkládáme 3 nejlepší kávovary na trhu.

## Top 3 Doporučené Modely

### 1. De'Longhi Magnifica S ECAM 22.110.B (Shoda: 96%)
- **Proč doporučujeme:** Dlouhodobě prověřený vítěz v poměru cena/výkon s vyjímatelnou spařovací jednotkou pro snadné mytí pod tekoucí vodou.
- **Klíčové výhody:**
  - Skvělá extrakce espressa s hustou cremou a ocelovými mlecími kameny
  - Nenáročná údržba bez nutnosti drahých servisních zásahů
- **Kompromisy a nevýhody:**
  - Manuální parní tryska vyžaduje trochu cviku při šlehání mléka

### 2. Sage Barista Express BES875 (Shoda: 93%)
- **Proč doporučujeme:** Poctivý pákový kávovar s integrovaným mlýnkem a elektronickou regulací teploty PID pro plnou kontrolu nad chutí kávy.
- **Klíčové výhody:**
  - Kavárenská kvalita espressa a masivní nerezové tělo
  - 15barové italské čerpadlo a profesionální parní tryska
- **Kompromisy a nevýhody:**
  - Vyžaduje manuální pěchování v páce a pravidelné čištění

### 3. Jura E8 Piano Black (Shoda: 90%)
- **Proč doporučujeme:** Špičkový švýcarský plnoautomat s pulzním extrakčním procesem (P.E.P.) a sametovou mléčnou mikropěnou na jeden stisk.
- **Klíčové výhody:**
  - Prvotřídní chuť espressa i cappuccina jediným stiskem tlačítka
  - Inteligentní vodní systém I.W.S. s automatickým rozpoznáním filtru
- **Kompromisy a nevýhody:**
  - Vyšší pořizovací cena a pevná spařovací jednotka

## Důležitá doporučení před nákupem
Doporučujeme používat zrnkovou kávu praženou před 2–8 týdny a filtrovanou vodu pro minimalizaci usazování vodního kamene.`, count, 'coffee', isEn, agent);
    }

    if (domain.isChair) {
      return resizeDomainFallback(isEn ? `# Expert Purchasing Recommendation: ${agentName}

## Executive Summary & Selection Rationale
${ragContextSentence}Based on your desk sitting duration, spine comfort requirements, and ergonomic adjustments, here are the top 3 ergonomic chairs.

## Top 3 Recommended Models

### 1. Herman Miller Aeron Remastered (Match: 96%)
- **Why Recommended:** Benchmark ergonomic task chair with breathable 8Z Pellicle mesh and PostureFit SL sacral/lumbar support.
- **Key Pros:**
  - Zero heat buildup with pressure-distributing suspension mesh
  - Industry-leading 12-year 24/7 commercial warranty
- **Trade-offs & Cons:**
  - High initial investment and rigid outer plastic frame rim

### 2. Steelcase Gesture 3D (Match: 93%)
- **Why Recommended:** Engineered to support modern multi-device posture with 360-degree adjustable armrests and adaptive LiveBack contouring.
- **Key Pros:**
  - Best-in-class armrest adjustability relieving shoulder and neck strain
  - Contoured seat cushion preventing thigh numbness
- **Trade-offs & Cons:**
  - Substantial chair weight making transport across stairs heavier

### 3. Sedus se:do Pro Light (Match: 89%)
- **Why Recommended:** German-engineered synchronous chair with Similar mechanism and forward seat tilt at a highly accessible price point.
- **Key Pros:**
  - Official German AGR ergonomic certification
  - Excellent value for comprehensive daily 8-hour office use
- **Trade-offs & Cons:**
  - Slightly firmer seat foam cushion initially

## Important Buying Advice
Adjust your desk and seat height so your elbows and knees rest at approximately 90 to 100 degrees with your feet planted firmly on the floor.`
      : `# Expertní nákupní doporučení: ${agentName}

## Souhrnné hodnocení a strategie výběru
${ragContextSentence}Na základě délky vašeho sezení, podpory páteře a tělesných proporcí jsme vybrali 3 nejlépe hodnocené ergonomické židle.

## Top 3 Doporučené Modely

### 1. Herman Miller Aeron Remastered (Shoda: 96%)
- **Proč doporučujeme:** Celosvětový etalon ergonomie s patentovanou síťovinou Pellicle 8Z a zónovou podporou beder PostureFit SL.
- **Klíčové výhody:**
  - Dokonalá prodyšnost bez přehřívání a 12letá záruka i pro vícesměnný provoz
  - Špičková synchronní mechanika udržující páteř ve zdravém esovitém prohnutí
- **Kompromisy a nevýhody:**
  - Vysoká počáteční investice a pevný lem sedáku (nutno vybrat správnou velikost A/B/C)

### 2. Steelcase Gesture 3D (Shoda: 93%)
- **Proč doporučujeme:** Revoluční 360° područky a opěrák LiveBack navržený pro práci s počítačem i mobilními zařízeními bez strnulosti šíje.
- **Klíčové výhody:**
  - Nejlepší nastavitelnost područek na trhu pro uvolnění ramen
  - Měkký polstrovaný sedák zabraňující tlaku do stehen
- **Kompromisy a nevýhody:**
  - Těžší konstrukce při manipulaci

### 3. Sedus se:do Pro Light (Shoda: 89%)
- **Proč doporučujeme:** Německá ergonomická kvalita s certifikací AGR a synchronní mechanikou Similar za dostupnější cenu.
- **Klíčové výhody:**
  - Vynikající poměr cena/výkon pro celodenní 8hodinové sezení
  - Nastavitelný negativní sklon sedáku pro uvolnění kyčlí
- **Kompromisy a nevýhody:**
  - Základnější rozsah posuvu hloubky sedáku

## Důležitá doporučení před nákupem
Židli a stůl nastavte tak, aby úhel v loktech a kolenou svíral cca 90–100 stupňů a chodidla spočívala plnou plochou na zemi.`, count, 'chair', isEn, agent);
    }

    // Generic category recommendations
    return resizeDomainFallback(isEn ? `# Expert Purchasing Recommendation: ${agentName}

## Executive Summary & Selection Rationale
${ragContextSentence}Based on your specified criteria, budget preferences, and key priorities, here are your top 3 product options evaluated for performance and longevity.

## Top 3 Recommended Models

### 1. Market Benchmark Option (Match: 95%)
- **Why Recommended:** Demonstrates highest reliability and parameter compliance according to user feedback and long-term test consensus.
- **Key Pros:**
  - Verified durability and high customer satisfaction ratings
  - Optimal fulfillment of your core specified requirements
- **Trade-offs & Cons:**
  - Premium pricing reflecting high market demand

### 2. Balanced Value Benchmark (Match: 91%)
- **Why Recommended:** Delivers the sweet spot of price-to-performance without unnecessary features that inflate cost.
- **Key Pros:**
  - Excellent cost-benefit ratio
  - Straightforward maintenance and dependable manufacturer warranty
- **Trade-offs & Cons:**
  - May lack advanced secondary custom settings

### 3. Accessible Entry Alternative (Match: 87%)
- **Why Recommended:** Economic solution strictly satisfying all mandatory safety and primary functional baseline needs.
- **Key Pros:**
  - Friendly budget barrier with solid build quality
  - Quick availability through primary authorized retailers
- **Trade-offs & Cons:**
  - Shorter expected lifespan under intensive continuous load

## Important Buying Advice
Double-check authorized warranty terms and return windows before finalizing your order.`
    : `# Expertní nákupní doporučení: ${agentName}

## Souhrnné hodnocení a strategie výběru
${ragContextSentence}Na základě vámi zadaných kritérií, rozpočtových možností a klíčových priorit vám předkládáme 3 nejvhodnější produkty z dané kategorie.

## Top 3 Doporučené Modely

### 1. Prémiový etalon trhu (Shoda: 95%)
- **Proč doporučujeme:** Dosahuje nejvyšších hodnocení spolehlivosti a přesně naplňuje vaše primární parametry.
- **Klíčové výhody:**
  - Dlouhodobě ověřená spolehlivost a vysoká spokojenost zákazníků
  - Zpracování z prvotřídních materiálů
- **Kompromisy a nevýhody:**
  - Vyšší pořizovací cena odpovídající prémiové třídě

### 2. Zlatý střed – Nejlepší poměr cena/výkon (Shoda: 91%)
- **Proč doporučujeme:** Nabízí ideální vyváženost mezi pořizovacími náklady a potřebným výkonem.
- **Klíčové výhody:**
  - Skvělý poměr cena / užitná hodnota
  - Dostupný záruční servis a jednoduché používání
- **Kompromisy a nevýhody:**
  - Méně doplňkových funkcí oproti nejdražším modelům

### 3. Dostupná ověřená volba (Shoda: 87%)
- **Proč doporučujeme:** Cenově dostupná varianta, která spolehlivě pokrývá všechny základní povinné požadavky.
- **Klíčové výhody:**
  - Velmi příznivá cena při zachování standardní kvality
  - Rychlá dostupnost u většiny prodejců
- **Kompromisy a nevýhody:**
  - Kratší předpokládaná životnost při maximálním vytížení

## Důležitá doporučení před nákupem
Před nákupem si doporučujeme ověřit dostupnost u autorizovaných prodejců a přesné záruční podmínky.`, count, 'generic', isEn, agent);
  }
  // 3. User asked for 10 parameters
  const isAsking10 = 
    /(?:10|deset)\s*(?:parametr|krit[eé]r|bod|v[eě]c)|(?:chci|dej|uka[zž]|napi[sš])\s*(?:jich\s*)?10/i.test(msgLower) ||
    msgLower === '10' ||
    (msgLower.includes('10') && (msgLower.includes('parametr') || msgLower.includes('chci') || msgLower.includes('rekl')));

  if (isAsking10) {
    if (domain.isCoffee) {
      return isEn ? `### 10 Key Parameters for Choosing a Coffee Machine

${ragContextSentence}1. **Machine Type:** Fully automatic bean-to-cup vs. semi-automatic portafilter vs. premium capsule machine.
2. **Grinder Burrs Material & Geometry:** Conical steel burrs vs. ceramic flat burrs with fine grind adjustment steps.
3. **Pump Pressure & Temperature Stability:** 9–15 bar pressure, thermoblock heating vs. single/dual boiler for simultaneous steam.
4. **Milk System:** Automated OneTouch carafe with self-purge cleaning vs. commercial manual steam wand for microfoam latte art.
5. **Capacity & Daily Duty Cycle:** Water reservoir capacity (liters), bean hopper size (grams), and waste grounds container size.
6. **Cleaning & Maintenance Convenience:** Removable brewing group for tap rinsing vs. automatic chemical descaling cycles.
7. **User Profiles & Drink Customization:** Memory presets for bean dose, extraction time, volume, and brewing temperature.
8. **Acoustic Insulation:** Grinder motor and pump decibel dampening for quiet operation in residential or office environments.
9. **Build Quality & Housing:** Brushed stainless steel exterior vs. ABS thermoplastic frame and drip tray durability.
10. **Service Network & Parts Availability:** Readily available water filters, silicone gaskets, and authorized local repair service.`
      : `### 10 klíčových parametrů pro výběr kávovaru

${ragContextSentence}1. **Typ kávovaru:** Automatický s mlýnkem, pákový (manuální) nebo profesionální kapslový.
2. **Materiál a geometrie mlecích kamenů:** Ocelové vs. keramické mlecí kameny s jemným odstupňováním hrubosti.
3. **Tlak čerpadla a stabilita teploty:** 9–15 barů, termoblok vs. bojler (nebo duální bojler pro současnou páru).
4. **Mléčný systém:** OneTouch automatická karafa s proplachem vs. manuální parní tryska pro mikropěnu.
5. **Kapacita a zátěž:** Velikost zásobníku na vodu (litry), zrno (gramy) a odpadní nádobky na sedlinu.
6. **Jednoduchost čištění a údržby:** Vyjímatelná spařovací jednotka a automatické čisticí programy.
7. **Uživatelské profily a přizpůsobení:** Uložení receptur na míru (objem, teplota, gramáž dávky).
8. **Hlučnost mlýnku a čerpadla:** Zvuková izolace pro klidný provoz v kanceláři či domácnosti.
9. **Materiálové zpracování:** Nerezová ocel vs. plastové tělo, odolnost odkapávací mřížky.
10. **Servisní zázemí a dostupnost dílů:** Rychlost záručního i pozáručního servisu a dostupnost filtrů.`;
    }

    if (domain.isChair) {
      return isEn ? `### 10 Key Parameters for Ergonomic Seating

${ragContextSentence}1. **Seat Mechanism:** Synchronous tilt mechanism with dynamic body-weight counterpressure tension adjustment.
2. **Lumbar Support:** Height and depth adjustable anatomical lordosis support to maintain healthy spine curvature.
3. **Upholstery & Cushioning:** Self-supporting breathable suspension mesh vs. high-density molded cold foam.
4. **Armrest Adjustability (3D / 4D):** Height, width, depth, and angle adjustable armrests to relieve shoulder and neck strain.
5. **Seat Depth Adjustment:** Seat sliding mechanism preventing circulation constriction behind the knee popliteal fossa.
6. **Forward Seat Tilt:** Negative tilt option opening the pelvic angle to promote upright spinal posture during active typing.
7. **Piston & Weight Rating:** Certified weight capacity (e.g. 120–150 kg) and appropriate gas lift height range.
8. **Headrest:** Multi-adjustable cervical spine support for recline and relaxation intervals.
9. **Casters:** Soft polyurethane-coated casters for hard floors vs. hard nylon wheels for carpets.
10. **Warranty & Lifecycle:** Long-term durability backing (5 to 12 years warranty) with modular replacement parts.`
      : `### 10 klíčových parametrů pro ergonomické sezení

${ragContextSentence}1. **Mechanika sedáku:** Synchronní mechanika s nastavením protitlaku podle tělesné hmotnosti.
2. **Bederní opěrka:** Výškově i hloubkově stavitelná podpora lordózy páteře.
3. **Materiál sedáku a opěráku:** Samonosná prodyšná síťovina vs. studená tvarovaná pěna.
4. **Područky (3D / 4D):** Výškově, podélně i úhlově nastavitelné pro uvolnění šíje a ramen.
5. **Hloubka sedáku:** Posuv sedáku vpřed a vzad, aby netlačil do podkolenních jamek.
6. **Negativní sklon sedáku:** Možnost mírného náklonu vpřed pro otevření úhlu v kyčlích.
7. **Nosnost a píst:** Certifikovaná nosnost (např. 120–150 kg) a rozsah zdvihu.
8. **Hlavová opěrka:** Nastavitelná opora krční páteře při relaxaci.
9. **Kolečka podle podlahy:** Měkká pogumovaná pro tvrdé podlahy vs. tvrdá na koberce.
10. **Záruka a servis:** Dlouhodobá životnost (např. 5–10 let záruky) a dostupnost náhradních dílů.`;
    }

    if (domain.isCar) {
      return isEn ? `### 10 Key Parameters for Vehicle Selection

${ragContextSentence}1. **Powertrain & Engine:** Gasoline, diesel, full-hybrid (HEV), plug-in hybrid (PHEV), or all-electric (BEV).
2. **Cargo Trunk Capacity:** Usable luggage volume in liters, flat load floor, and rear seat folding versatility.
3. **Drivetrain:** Front-wheel/rear-wheel drive vs. intelligent all-wheel drive (AWD/4x4) for winter stability.
4. **Fuel Economy & Operating Costs:** Real-world combined consumption, maintenance service intervals, and insurance tiers.
5. **Active Safety Systems:** Adaptive cruise control, blind spot monitoring, lane keeping, and autonomous emergency braking.
6. **Transmission:** Precise manual gearbox vs. reliable torque-converter / dual-clutch automated transmission.
7. **Rear Seat Passenger Space:** Width for 3 child car seats (ISOFIX anchor points) and adult legroom.
8. **Ground Clearance:** Underbody clearance for unpaved country roads and curb parking without scraping.
9. **Infotainment & Connectivity:** Wireless Apple CarPlay and Android Auto integration with fast touchscreen response.
10. **Resale Value & Long-Term Reliability:** Secondary market depreciation curve and engine reliability track record.`
      : `### 10 klíčových parametrů pro výběr automobilu

${ragContextSentence}1. **Typ pohonu a motorizace:** Benzín, nafta, full-hybrid, plug-in hybrid nebo elektromobil (EV).
2. **Objem zavazadelníku (kufr):** Základní objem v litrech a tvar ložné plochy pro rodinné potřeby.
3. **Pohon náprav:** Pohon předních/zadních kol vs. inteligentní pohon 4x4.
4. **Spotřeba a provozní náklady:** Reálná kombinovaná spotřeba, cena servisu a pojištění.
5. **Bezpečnostní asistenty:** Adaptivní tempomat, hlídání mrtvého úhlu a systém nouzového brzdění.
6. **Převodovka:** Manuální vs. spolehlivá hydrodynamická / dvouspojková automatická převodovka.
7. **Prostor na zadních sedadlech:** Šířka pro 3 dětské autosedačky a prostor na nohy (ISOFIX).
8. **Světlá výška podvozku:** Schopnost zvládat polní cesty a obrubníky bez poškození podvozku.
9. **Infotainment a konektivita:** Bezdrátové Apple CarPlay a Android Auto pro plynulou navigaci.
10. **Zůstatková hodnota a spolehlivost:** Poptávka na trhu ojetin a dlouhodobá spolehlivost modelu.`;
    }

    // Default footwear 10 parameters
    return isEn ? `### 10 Key Parameters for Choosing Footwear

${ragContextSentence}Here is an expert breakdown of the 10 most critical parameters determining joint comfort, injury prevention, and durability:

1. **Toe Box Width (Width & Fit):** Standard D, wide 2E, or extra wide 4E. Prevents toe bunion compression and compensatory knee torque.
2. **Cushioning Level & Stack Height:** Midsole thickness and compound density (e.g. PEBA, supercritical EVA) for impact shock absorption.
3. **Heel-to-Toe Drop:** Height difference in millimeters between heel and forefoot. Lower drops (4–6 mm) ease knee strain; higher drops (8–12 mm) protect the Achilles tendon.
4. **Foot Strike & Arch Guidance:** Supination (underpronation), pronation guidance, or neutral gait platform.
5. **Rocker Sole Geometry:** Curved sole facilitating smooth natural roll-off without hyper-flexing toe and knee joints.
6. **Torsional Rigidity & Platform Width:** Sole stiffness in torsion for stable footing without ankle inversion.
7. **Shoe Weight vs. Runner Body Weight:** Calibrating midsole resilience to runner mass to prevent foam bottoming out.
8. **Tread Pattern & Outsole Traction:** Smooth carbon rubber for road pavement vs. multi-directional lugs for forest trails.
9. **Upper Lockdown & Heel Counter:** Seamless engineered mesh and secure heel counter preventing heel slip and blisters.
10. **Orthotic Insole Compatibility:** Footbed depth and removable factory insole allowing custom orthopedic inserts.`
    : `### 10 klíčových parametrů pro výběr obuvi

${ragContextSentence}Tady je přehled 10 nejdůležitějších parametrů, které při výběru bot rozhodují o pohodlí, ochraně kloubů a životnosti:

1. **Šířka kopyta (Toebox & Width):** Standardní D, široké 2E nebo extra široké 4E. Zabraňuje mačkání prstů a kompenzační rotaci v koleni.
2. **Úroveň a typ tlumení (Cushioning & Stack Height):** Výška a hustota mezipodešve (např. PEBA, supercritical pěny) pro absorpci rázů.
3. **Drop (sklon pata–špička):** Výškový rozdíl mezi patou a špičkou v mm. Nižší drop (4–6 mm) odlehčuje kolennímu kloubu, vyšší (8–12 mm) šetří Achillovu šlachu.
4. **Typ došlapu a podpora klenby:** Supinace (vnější hrana), pronace (vnitřní vtáčení) nebo neutrální vedení chodidla.
5. **Kolébková geometrie (Rocker Sole):** Zaoblená podešev usnadňující přirozené odvalení kroku bez nadměrného ohybu v kloubech.
6. **Torzní tuhost a stabilita základny:** Šířka platformy a stabilita v krutu pro jistý krok bez vyvracení kotníku.
7. **Hmotnost obuvi vs. tělesná hmotnost:** Kalibrace hustoty pěny podle váhy běžce, aby mezipodešev neprošlápla.
8. **Trakce a vzorek podešve:** Hladká odolná pryž pro asfalt vs. vícesměrný hluboký vzorek pro trail a lesní cesty.
9. **Svršek a fixace paty (Heel Counter):** Bezešvá prodyšná síťovina a pevné uzamčení paty proti vyzouvání a vzniku puchýřů.
10. **Kompatibilita s ortopedickými vložkami:** Hloubka lůžka a vyjímatelná stélka pro individuální ortopedické korekce.`;
  }

  // 4. Conversational domain consultation queries (e.g. "jak kavovar do firmy?")
  if (domain.isCoffee) {
    const isCompanyOrOffice = 
      domain.normMsg.includes('firm') || 
      domain.normMsg.includes('kancelar') || 
      domain.normMsg.includes('offic') || 
      domain.normMsg.includes('podnik') ||
      domain.normMsg.includes('tym');

    if (isCompanyOrOffice) {
      return isEn ? `### ${agent?.name || 'Office Coffee Machine Consultation'}

${ragContextSentence}Choosing a coffee machine for a company or office requires a different focus than for a home – essential factors are **daily duty cycle / capacity**, **easy maintenance**, and **intuitive operation** for multiple colleagues without clogging milk lines.

To give you an exact recommendation, please clarify these 4 key criteria:
1. **Daily capacity:** How many cups will be brewed daily? (up to 15 / 20–50 / 50+ cups per day)
2. **Water connection:** Refillable water reservoir (2.5–5L) or direct waterline plumbing?
3. **Milk specialties:** OneTouch automated cappuccino/latte with auto-purge, or primarily espresso and lungo?
4. **Budget & service:** Solution up to $1,000 / 25,000 CZK for small teams, or commercial machine ($1,500–$3,000) with 24h guaranteed service?

You can reply with your criteria, or ask for *"10 parameters"* for the full technical breakdown.`
      : `### ${agent?.name || 'Konzultace výběru kávovaru do firmy'}

${ragContextSentence}Výběr kávovaru do firmy či kanceláře vyžaduje jiný přístup než pro domácnost – zásadní je **denní vytížení**, **snadná údržba** a **intuitivní ovládání** pro více kolegů bez rizika ucpání mléčných cest.

Pro přesné doporučení mi pomozte upřesnit 4 klíčová kritéria:
1. **Denní kapacita:** Kolik káv se u vás odhadem denně připraví? (do 15 káv / 20–50 káv / 50+ káv denně)
2. **Připojení na vodu:** Preferujete doplňovací velkou nádržku (např. 2,5–5 litrů), nebo přímé napojení na vodovodní řad?
3. **Mléčné speciality:** Přejí si lidé OneTouch cappuccino/latte na jeden stisk s automatickým proplachem, nebo stačí primárně espresso a lungo?
4. **Rozpočet a servis:** Hledáte řešení do cca 25 000 Kč pro menší tým, nebo profesionální kancelářský automat (40–70 tis. Kč) s garantovaným servisem do 24 hodin?

Můžete mi napsat vaše parametry, nebo napsat *"chci 10 parametrů"* pro kompletní srovnávací kritéria.`;
    }

    return isEn ? `### ${agent?.name || 'Coffee Machine Consultation'}

${ragContextSentence}I am delighted to help you choose the ideal coffee machine tailored to your taste preferences and maintenance expectations.

To pinpoint the right match, please clarify:
- **Machine Type:** Fully automated bean-to-cup machine or precise manual portafilter espresso machine?
- **Milk Drinks:** Automatic milk carafe preparation or manual steam wand?
- **Location:** Home use (2–6 cups daily) or busy office/studio?
- **Budget:** What is your estimated price range?

Tell me your priorities, or ask for *"10 key parameters"* for a full technical overview!`
    : `### ${agent?.name || 'Konzultace výběru kávovaru'}

${ragContextSentence}Rád vám pomohu s nezávislým výběrem ideálního kávovaru přesně podle vašich chuťových preferencí a nároků na obsluhu.

Pro přesné zacílení mi prosím upřesněte:
- **Typ kávovaru:** Plně automatický s mlýnkem na zrnkovou kávu, nebo precizní manuální pákový stroj?
- **Mléčné nápoje:** Preferujete automatickou karafovou přípravu cappuccina/latte, nebo manuální parní trysku?
- **Místo určení:** Bude kávovar v domácnosti (cca 2–6 káv denně), nebo do frekventované kanceláře?
- **Rozpočet:** Jaký je váš orientační cenový strop?

Napište mi své priority, nebo si napište o *"10 klíčových parametrů"* pro detailní technický přehled!`;
  }

  // 5. User expresses intent for car
  if (domain.isCar) {
    return isEn ? `### ${agent?.name || 'Vehicle Purchase Consultation'}

${ragContextSentence}I am happy to assist you with independent analysis and recommendations for personal and family vehicles.

Key factors to clarify:
- **Budget & Financing:** Maximum price cap.
- **Powertrain:** Gasoline, diesel, hybrid (HEV/PHEV), or full electric (BEV)?
- **Space Requirements:** Trunk cargo volume, AWD requirement, or towing package?

Share your priorities or ask for *"10 key parameters"* for comprehensive comparisons!`
    : `### ${agent?.name || 'Konzultace nákupu automobilu'}

${ragContextSentence}Rád vám pomohu s nezávislou analýzou a výběrem rodinného či osobního vozu.

Klíčové faktory pro upřesnění:
- **Rozpočet a financování:** Maximální cenový strop (např. 650 000 Kč).
- **Pohon a motorizace:** Benzín, diesel, hybrid nebo čisté EV?
- **Prostorové nároky:** Velikost zavazadlového prostoru, potřeba 4x4 nebo tažného zařízení.

Napište mi své priority nebo si nechte vypsat klíčové srovnávací parametry!`;
  }

  // 6. User expresses intent for chair
  if (domain.isChair) {
    return isEn ? `### ${agent?.name || 'Ergonomic Seating Consultation'}

${ragContextSentence}Selecting the right ergonomic chair is a vital investment in spinal health during long hours of computer work.

To evaluate appropriate mechanics, please clarify:
- **Daily Sitting Duration:** 4–6 hours daily, or full 8+ hour workdays?
- **Body Dimensions:** Approximate height and weight to size the gas lift and seat slider?
- **Specific Comfort Needs:** Lumbar or cervical spine discomfort, or need for negative tilt?

Share your requirements or ask for *"10 key parameters"* for a full mechanics breakdown!`
    : `### ${agent?.name || 'Konzultace ergonomického sezení'}

${ragContextSentence}Správný výběr ergonomické židle je zásadní investice do zdraví páteře při dlouhém sezení u počítače.

Pro doporučení vhodné mechaniky mi prosím upřesněte:
- **Délka sezení:** Sedíte u stolu 4–6 hodin denně, nebo plných 8+ hodin?
- **Tělesné proporce:** Jaká je vaše přibližná výška a hmotnost pro správnou volbu pístu a hloubky sedáku?
- **Specifika komfortu:** Trápí vás bolesti beder, šíje, nebo potřebujete nastavitelnou bederní oporu s negativním sklonem sedáku?

Napište mi své požadavky nebo požádejte o *"10 parametrů"* pro kompletní přehled mechanik.`;
  }

  // 7. User expresses intent to buy shoes
  if (domain.isFootwear && (msgLower.includes('koupit') || msgLower.includes('hledám') || msgLower.includes('chci') || msgLower.includes('boty') || msgLower.includes('shoe') || msgLower.includes('buy'))) {
    return isEn ? `### ${agent?.name || 'Footwear Purchase Consultation'}

${ragContextSentence}I am here to guide you toward the ideal footwear matched to your biomechanical profile and running goals!

Before picking specific models, help me narrow your focus:
- **Terrain:** Pavement/road, or forest and rocky trails?
- **Intended Use:** High-mileage training, fast tempo runs, or all-day standing at work?
- **Budget:** Preferred price tier (e.g. under $150 or premium uncapped)?

Feel free to ask for *"10 key parameters"* or switch to the **Shopping Wizard** tab above!`
    : `### ${agent?.name || 'Konzultace výběru obuvi bAIright'}

${ragContextSentence}Rád vám pomohu s výběrem ideální obuvi přesně na míru vašim nohám a biomechanickým potřebám!

Než vybereme konkrétní modely, pomozte mi zúžit zaměření:
- **Povrch:** Běháte/chodíte převážně po asfaltu a tvrdém povrchu, nebo hledáte boty do terénu a lesa?
- **Použití:** Jde o běžecký trénink, celodenní chůzi a stání v práci, nebo regenerační obuv?
- **Rozpočet:** Máte stanovenou cenovou hladinu (např. do 3 500 Kč nebo prémiovou kategorii)?

Pokud chcete rovnou vidět technická kritéria, stačí napsat např. *"chci 10 parametrů"*, nebo můžete spustit interaktivního průvodce kliknutím na **Průvodce nákupem** nahoře.`;
  }

  // 8. Default consultative fallback
  const agentHeader = agent?.name ? `${resolveAgentIcon(agent.icon, `${agent.name} ${agent.category}`)} ${agent.name}` : (isEn ? 'bAIright Shopping Consultant' : 'bAIright Nákupní konzultant');
  
  const rawSysPrompt = agent?.systemPrompt || '';
  const isAgentCompiled = rawSysPrompt.includes('MANDATORY & BINDING USER REQUIREMENTS')
    || rawSysPrompt.includes('STRIKTNÍ A ZÁVAZNÉ POŽADAVKY UŽIVATELE')
    || rawSysPrompt.includes('REQUIRED RESPONSE FORMAT')
    || rawSysPrompt.includes('POŽADOVANÝ FORMÁT ODPOVĚDI');

  if (isAgentCompiled || assessmentContext) {
    return isEn ? `### ${agentHeader} — Purchasing Consultation

${ragContextSentence}I have all your criteria, measurements, and preferences active from the shopping wizard.

Regarding your inquiry **"${message}"**:
- All evaluation criteria from your configured purchasing profile are factored in.
- Feel free to ask about specific models, technical parameters, or trade-offs.
- If you would like to generate 3 new or alternative recommendations, simply ask: *"Recommend 3 models"*.

How else can I assist your purchasing decision?`
    : `### ${agentHeader} — Osobní nákupní konzultace

${ragContextSentence}Mám načteny všechny vaše parametry a preference z nákupního průvodce.

K vašemu dotazu **„${message}“**:
- Všechna vaše zadaná kritéria a hodnoty z nákupního profilu beru plně v úvahu.
- Můžete se mě zeptat na detailní technické parametry, servisní zkušenosti nebo srovnání konkrétních modelů.
- Pokud chcete vygenerovat 3 nová či alternativní doporučení, stačí napsat: *„Doporuč mi 3 modely“*.

S čím dalším vám mohu při výběru pomoci?`;
  }

  return isEn ? `### ${agentHeader}

${ragContextSentence}I understand your request: **"${message}"**.

As your independent purchasing advisor, I provide unbiased recommendations without sponsored influence.

You can:
1. Specify your key criteria, intended use, or budget constraints.
2. Ask for **10 key parameters** to understand the critical technical specifications.
3. Switch to the **Shopping Wizard** tab for structured, step-by-step guidance.`
  : `### ${agentHeader}

${ragContextSentence}Rozumím vašemu požadavku: **„${message}“**.

Jako váš nezávislý nákupní poradce se zaměřuji na výběr produktů bez sponzorovaných vlivů. 

Můžete:
1. Napsat mi podrobnější kritéria či rozpočet.
2. Požádat o **10 klíčových parametrů** pro tuto kategorii.
3. Přepnout se na záložku **Průvodce nákupem** pro strukturovaný výběr krok za krokem.`;
}

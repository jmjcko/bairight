/**
 * chat-intent-classifier.ts
 *
 * Robust classification and prompt formulation for interactive shopping consultant chat.
 * Distinguishes between:
 * 1. 'conversational_dialogue': Direct questions, explanations (e.g. "proč mi nabízíš pouze duotone?",
 *    "proč je to tak drahé?", "jaký je rozdíl mezi X a Y"), comparisons, technical inquiries,
 *    feedback, or questions challenging existing recommendations.
 * 2. 'recommendation_request': Explicit requests to generate or re-evaluate 3–5 product recommendations
 *    (e.g. "doporuč mi 3 modely", "proveď průzkum znovu", "chci 3 nová doporučení", "re-run research").
 */

export type ChatIntent = 'recommendation_request' | 'conversational_dialogue';

/**
 * Strips the rigid initial evaluation report template (# Expert Purchasing Recommendation...)
 * from a compiled wizard prompt, leaving only the persona, user criteria, parameters, and constraints.
 */
export function stripReportTemplateFromPrompt(rawPrompt: string): string {
  if (!rawPrompt) return '';
  const cutMarkers = [
    '### REQUIRED RESPONSE FORMAT',
    '### POŽADOVANÝ FORMÁT ODPOVĚDI',
    '# Expert Purchasing Recommendation',
    '# Expertní nákupní doporučení',
  ];
  let cleaned = rawPrompt;
  for (const marker of cutMarkers) {
    const idx = cleaned.indexOf(marker);
    if (idx !== -1) {
      cleaned = cleaned.substring(0, idx).trim();
    }
  }
  return cleaned;
}

/**
 * Classifies whether a user message in chat is an explicit request for fresh/updated 3–5 model recommendations,
 * or a conversational inquiry/question.
 */
export function classifyChatIntent(message: string): ChatIntent {
  const text = (message || '').toLowerCase().trim();
  if (!text) return 'conversational_dialogue';

  // Normalize accented characters for resilient regex matching
  const norm = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // 1. Check for questions questioning existing choices or seeking explanation
  // (e.g. "proč mi nabízíš pouze duotone", "proč tam není core", "jaký je rozdíl mezi X a Y",
  // "stojíš si za tímto doporučením?", "proč v doporučení chybí Nike?")
  const isQuestioningOrExplaining =
    /^(proc|duvod|jaktoze|why|how come|co kdyz|what if|kolik|kdy|kde|jak|ktery|jaka|jake|which|how|where|when)\b/i.test(norm) ||
    /proc\s+(?:mi\s+)?(?:nabizis|doporucujes|vybiras|davas|tam\s+je|tam\s+neni|pouze|jen|vyhradne|zrovna)/i.test(norm) ||
    /why\s+(?:are\s+you\s+)?(?:offering|recommending|choosing|suggesting|picking|giving|only|specifically)/i.test(norm) ||
    /(?:vysvetli|objasni|rozeber|explain|clarify|elaborate)/i.test(norm) ||
    /(?:rozdil|srovnej|porovnej|difference|compare|\bversus\b|\bvs\.?\b)/i.test(norm) ||
    /(?:jak\s+funguje|jak\s+casto|jaky\s+ma\s+vliv|how\s+does|how\s+often)/i.test(norm) ||
    /(?:co\s+rikas\s+na|a\s+co\s+znacka|what\s+about|what\s+do\s+you\s+think)/i.test(norm) ||
    (norm.endsWith('?') && (
      norm.includes('proc') || 
      norm.includes('why') || 
      norm.includes('duvod') || 
      norm.includes('rozdil') ||
      norm.includes('stojis') ||
      norm.includes('chybi') ||
      norm.includes('znack') ||
      norm.includes('model') ||
      norm.includes('cena') ||
      norm.includes('vaha') ||
      norm.includes('hmotnost') ||
      norm.includes('velikost')
    ));

  if (isQuestioningOrExplaining) {
    // If the question is questioning existing results, it is ALWAYS conversational
    // UNLESS it explicitly commands a fresh batch of models:
    // e.g. "proč mi místo toho nenavrhneš 3 jiné modely?"
    const explicitlyCommandsNew = /(?:doporuc|navrhni|vygeneruj|recommend|give\s+me)\s+(?:mi\s+)?(?:dalsi|jine|nove|(?:10|[1-9])|tri|ctyri|pet|sest|sedm|osm|devet|deset|other|new)\s+(?:model\w*|produkt\w*|vyber|alternativ\w*|models?|products?|alternatives?)/i.test(norm);
    if (!explicitlyCommandsNew) {
      return 'conversational_dialogue';
    }
  }

  // 2. Explicit triggers for generating full 1–10 product recommendations
  const recommendationTriggers: RegExp[] = [
    // Re-run research / retry commands
    /(?:proved|spust|udelej)\s+(?:prosim\s+)?(?:pruzkum|vyhledavani|vyber|resersi).*(?:znovu|opet)/i,
    /(?:re-?run|run)\s+(?:the\s+)?(?:market\s+)?research/i,
    /(?:zkus|zkuste)\s+to\s+znovu/i,
    /(?:prehodnot|re-?evaluate)\s+(?:doporuceni|vyber|recommendations)/i,
    
    // Explicit commands asking for 1–10 models / products / alternatives (flexible word ordering)
    /(?:doporuc|navrhni|ukaz|vyber|vygeneruj|recommend|suggest|give\s+me|show\s+me)\b.*?\b(?:10|[1-9]|jeden|dva|dve|tri|ctyri|pet|sest|sedm|osm|devet|deset|one|two|three|four|five|six|seven|eight|nine|ten)\b.*?\b(?:model|modely|modelu|produkt|produkty|produktu|kousek|kousky|kousku|moznost|moznosti|alternativa|alternativy|models?|products?|options?|choices?|alternatives?)\b/i,
    /\b(?:10|[1-9]|jeden|dva|dve|tri|ctyri|pet|sest|sedm|osm|devet|deset|one|two|three|four|five|six|seven|eight|nine|ten)\b.*?\b(?:doporuc|navrhni|ukaz|vyber|vygeneruj|recommend|suggest)\b.*?\b(?:model|modely|modelu|produkt|produkty|produktu|kousek|kousky|kousku|moznost|moznosti|alternativa|alternativy|models?|products?|options?|choices?|alternatives?)\b/i,
    
    // Explicit request for 1–10 recommendations
    /(?:chci|dej\s+mi|give\s+me)\s+(?:10|[1-9]|jedno|dve|tri|ctyri|pet|sest|sedm|osm|devet|deset|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:nove\s+|nova\s+|novych\s+|konkretni\s+|konkretnich\s+|jine\s+|jina\s+|jinych\s+)?(?:doporuceni|recommendations?)/i,

    // Standalone "top N" request
    /\btop\s*(?:10|[1-9])\b/i,
    /\bnejlepsi(?:ch)?\s+(?:10|[1-9])\b/i,
    /\b(?:10|[1-9])\s+nejlepsi(?:ch)?\s+(?:model|modely|modelu|produkt|produkty|produktu)\b/i,
    /\b(?:10|[1-9])\s+best\s+(?:models?|products?)\b/i,
    
    // Quick prompt triggers from wizard
    /na\s+zaklade.*(?:doporuc|navrhni|vyber|vygeneruj)/i,
    /based\s+on.*(?:recommend|suggest|give|show)/i,
  ];

  for (const trigger of recommendationTriggers) {
    if (trigger.test(norm)) {
      return 'recommendation_request';
    }
  }

  // Default for all other chat inquiries: conversational dialogue!
  return 'conversational_dialogue';
}

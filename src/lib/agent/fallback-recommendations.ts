/**
 * Extra offline fallback recommendations (#4 and #5) used when the user chose 4 or 5 items
 * on the last wizard step (ticket #1). Items #1–#3 stay in the routes that already own them,
 * so the default 3-item answers are unchanged. Shared by the evaluate-universal-agent route
 * (JSON result) and the chat route (Markdown answer).
 */
import type { UniversalRecommendationItem } from './universal-agent-schema';

export type FallbackDomain = 'shoes' | 'coffee' | 'chair' | 'generic';

export function getExtraFallbackRecommendations(
  domain: FallbackDomain,
  isEn: boolean,
  agent: { id?: string; name?: string } = {}
): UniversalRecommendationItem[] {
  switch (domain) {
    case 'shoes':
      return isEn ? [
        {
          id: 'new-balance-1080-v13-wide',
          brand: 'New Balance',
          model: 'Fresh Foam X 1080v13 (Wide 2E)',
          matchScore: 89,
          reasoning: 'Soft Fresh Foam X midsole and a wide 2E fit for long easy runs with reduced impact on the joints.',
          pros: ['Plush cushioning for long distances', 'Available in several widths'],
          cons: ['Less pronounced rocker than dedicated knee-relief models'],
        },
        {
          id: 'asics-gel-nimbus-26-wide',
          brand: 'ASICS',
          model: 'Gel-Nimbus 26 (Wide 2E)',
          matchScore: 87,
          reasoning: 'High-stack neutral trainer with PureGEL heel cushioning that softens heel-strike landings.',
          pros: ['Very soft heel landings', 'Roomy knit upper'],
          cons: ['Higher drop (8 mm) than the lowest-drop options'],
        },
      ] : [
        {
          id: 'new-balance-1080-v13-wide',
          brand: 'New Balance',
          model: 'Fresh Foam X 1080v13 (Wide 2E)',
          matchScore: 89,
          reasoning: 'Měkká mezipodešev Fresh Foam X a široké provedení 2E pro dlouhé klidné běhy se sníženým zatížením kloubů.',
          pros: ['Měkké tlumení pro dlouhé vzdálenosti', 'Dostupné ve více šířkách'],
          cons: ['Méně výrazná kolébka než u modelů zaměřených na úlevu kolenům'],
        },
        {
          id: 'asics-gel-nimbus-26-wide',
          brand: 'ASICS',
          model: 'Gel-Nimbus 26 (Wide 2E)',
          matchScore: 87,
          reasoning: 'Vysoce tlumená neutrální bota s gelem PureGEL v patě, který změkčuje došlap přes patu.',
          pros: ['Velmi měkký došlap na patu', 'Prostorný pletený svršek'],
          cons: ['Vyšší drop (8 mm) než u modelů s nejnižším dropem'],
        },
      ];
    case 'coffee':
      return isEn ? [
        {
          id: 'philips-5400-lattego',
          brand: 'Philips',
          model: 'Series 5400 LatteGo EP5447',
          matchScore: 88,
          reasoning: 'Fully automatic machine with the tube-free LatteGo milk system for quick milk drinks and easy cleaning.',
          pros: ['Milk system rinses clean in seconds', 'Wide choice of one-touch drinks'],
          cons: ['Plastic-heavy build compared to premium machines'],
        },
        {
          id: 'siemens-eq6-plus',
          brand: 'Siemens',
          model: 'EQ.6 plus s300',
          matchScore: 86,
          reasoning: 'Automatic bean-to-cup machine with a ceramic grinder and a one-touch milk system for several cups a day.',
          pros: ['Quiet ceramic grinder', 'Removable brewing unit'],
          cons: ['Milk tube needs regular manual cleaning'],
        },
      ] : [
        {
          id: 'philips-5400-lattego',
          brand: 'Philips',
          model: 'Series 5400 LatteGo EP5447',
          matchScore: 88,
          reasoning: 'Plně automatický kávovar s bezhadičkovým mléčným systémem LatteGo pro rychlé mléčné nápoje a snadné čištění.',
          pros: ['Mléčný systém se opláchne během několika sekund', 'Široká nabídka nápojů na jeden dotyk'],
          cons: ['Více plastových dílů než u prémiových kávovarů'],
        },
        {
          id: 'siemens-eq6-plus',
          brand: 'Siemens',
          model: 'EQ.6 plus s300',
          matchScore: 86,
          reasoning: 'Automatický kávovar s keramickým mlýnkem a mléčným systémem na jeden dotyk pro několik šálků denně.',
          pros: ['Tichý keramický mlýnek', 'Vyjímatelná spařovací jednotka'],
          cons: ['Mléčnou hadičku je nutné pravidelně ručně čistit'],
        },
      ];
    case 'chair':
      return isEn ? [
        {
          id: 'steelcase-leap-v2',
          brand: 'Steelcase',
          model: 'Leap V2',
          matchScore: 87,
          reasoning: 'LiveBack backrest that follows the spine and adjustable lumbar firmness for long sitting days.',
          pros: ['Very wide range of adjustments', 'Proven long-term durability'],
          cons: ['Upholstered back is warmer than mesh'],
        },
        {
          id: 'herman-miller-embody',
          brand: 'Herman Miller',
          model: 'Embody',
          matchScore: 85,
          reasoning: 'Pixelated support backrest that distributes pressure evenly and encourages movement while sitting.',
          pros: ['Even pressure distribution', 'Supports frequent posture changes'],
          cons: ['No separate lumbar adjustment'],
        },
      ] : [
        {
          id: 'steelcase-leap-v2',
          brand: 'Steelcase',
          model: 'Leap V2',
          matchScore: 87,
          reasoning: 'Opěradlo LiveBack, které kopíruje páteř, a nastavitelná tuhost bederní opěrky pro dlouhé sezení.',
          pros: ['Velmi široký rozsah nastavení', 'Ověřená dlouhá životnost'],
          cons: ['Čalouněné opěradlo hřeje více než síťovina'],
        },
        {
          id: 'herman-miller-embody',
          brand: 'Herman Miller',
          model: 'Embody',
          matchScore: 85,
          reasoning: 'Opěradlo s pixelovou podporou rovnoměrně rozkládá tlak a podporuje pohyb při sezení.',
          pros: ['Rovnoměrné rozložení tlaku', 'Podporuje časté změny polohy'],
          cons: ['Chybí samostatné nastavení bederní opěrky'],
        },
      ];
    case 'generic':
      return isEn ? [
        {
          id: `${agent.id || 'agent'}-recommended-4`,
          brand: 'Compact Option',
          model: `Space-Saving Choice for ${agent.name || ''}`,
          matchScore: 85,
          reasoning: 'Compact alternative that keeps your key requirements while needing less space.',
          pros: ['Smaller footprint', 'Simple setup'],
          cons: ['Smaller capacity than full-size models'],
        },
        {
          id: `${agent.id || 'agent'}-recommended-5`,
          brand: 'Budget Option',
          model: `Entry-Level Choice for ${agent.name || ''}`,
          matchScore: 82,
          reasoning: 'Lowest-cost option that still covers your primary requirements.',
          pros: ['Lowest purchase price', 'Covers the core requirements'],
          cons: ['Shorter warranty and fewer features'],
        },
      ] : [
        {
          id: `${agent.id || 'agent'}-recommended-4`,
          brand: 'Kompaktní volba',
          model: `Úsporný model pro ${agent.name || ''}`,
          matchScore: 85,
          reasoning: 'Kompaktní alternativa, která zachovává hlavní požadavky a zabere méně místa.',
          pros: ['Menší rozměry', 'Jednoduchá instalace'],
          cons: ['Menší kapacita než u plnohodnotných modelů'],
        },
        {
          id: `${agent.id || 'agent'}-recommended-5`,
          brand: 'Úsporná volba',
          model: `Základní model pro ${agent.name || ''}`,
          matchScore: 82,
          reasoning: 'Nejlevnější možnost, která stále pokrývá hlavní požadavky.',
          pros: ['Nejnižší pořizovací cena', 'Pokrývá základní požadavky'],
          cons: ['Kratší záruka a méně funkcí'],
        },
      ];
  }
}

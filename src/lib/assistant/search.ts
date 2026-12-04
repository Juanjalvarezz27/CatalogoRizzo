// Motor de búsqueda tolerante a errores tipográficos, presentaciones y categorías.

import { getAssistantCatalog, normalizeAssistantText } from "./catalogAdapter";
import type { AssistantItem, SaleMode } from "./types";

const STOP_WORDS = new Set([
  "hola", "buenas", "buen", "buenos", "dia", "dias", "tardes", "noches",
  "por", "favor", "porfa", "disculpa", "saludos", "amigo", "amiga", "pana", "jefe",
  "a", "al", "como", "cuanto", "cuesta", "costaria", "sale", "salen", "vale", "valen",
  "precio", "precios", "mayor", "detal", "tienen", "tienes", "tiene", "tendra", "tendran",
  "hay", "disponible", "disponibles", "disponibilidad", "manejan", "venden", "trabajan",
  "quiero", "quisiera", "queria", "necesito", "busco", "buscando", "ando", "dame", "deme",
  "ponme", "agrega", "agregar", "cotiza", "cotizar", "cotizame", "cotizacion",
  "pedido", "pedir", "comprar", "llevo", "llevar", "saber", "si", "and", "y", "mas",
  "de", "del", "la", "el", "los", "las", "un", "una", "unos", "unas", "para", "con", "en", "o",
  "caja", "cajas", "cj", "bulto", "bultos", "unidad", "unidades", "und", "botella", "botellas", "bot",
  "lata", "latas", "ver", "mostrar", "muestrame", "cuales", "cual", "que", "lista",
  "info", "informacion", "sobre", "me", "puedes", "dar", "son", "es", "esta", "estan",
  "ese", "esa", "eso", "este", "esto", "marca", "marcas", "tipo",
]);

const CATEGORY_ALIASES: Record<string, string> = {
  birra: "CERVEZAS AGUA",
  birras: "CERVEZAS AGUA",
  curda: "CERVEZAS AGUA",
  curdas: "CERVEZAS AGUA",
  cerveza: "CERVEZAS AGUA",
  cervezas: "CERVEZAS AGUA",
  cigarro: "CIGARROS",
  cigarros: "CIGARROS",
  cigarrillo: "CIGARROS",
  cigarrillos: "CIGARROS",
  tequila: "TEQUILAS - LICORES DE AGAVE",
  tequilas: "TEQUILAS - LICORES DE AGAVE",
  agave: "TEQUILAS - LICORES DE AGAVE",
  gin: "GINEBRAS",
  ginebra: "GINEBRAS",
  ginebras: "GINEBRAS",
  whisky: "WHISKY",
  wisky: "WHISKY",
  whiskey: "WHISKY",
  whiskys: "WHISKY",
  whiskies: "WHISKY",
  ron: "RONES",
  rones: "RONES",
  sangria: "SANGRIAS",
  sangrias: "SANGRIAS",
  vino: "VINOS",
  vinos: "VINOS",
  crema: "CREMAS",
  cremas: "CREMAS",
  espumante: "ESPUMANTE",
  espumantes: "ESPUMANTE",
  champana: "ESPUMANTE",
  brandy: "LICORES DE BRANDY",
  aguardiente: "AGUARDIENTES",
  aguardientes: "AGUARDIENTES",
  guaro: "AGUARDIENTES",
  malta: "MALTAS",
  maltas: "MALTAS",
  cafe: "CAFÉ Y HARINA",
  chocolate: "CHOCOLATES SUN SIN AZUCAR",
  chocolates: "CHOCOLATES SUN SIN AZUCAR",
  mezclador: "MEZCLADORES",
  mezcladores: "MEZCLADORES",
  energizante: "ENERGIZANTES Y SODAS",
  energizantes: "ENERGIZANTES Y SODAS",
  soda: "ENERGIZANTES Y SODAS",
  sodas: "ENERGIZANTES Y SODAS",
  caramelo: "FREEGEELS",
  caramelos: "FREEGEELS",
  nuevos: "PRODUCTOS NUEVOS",
};

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;

  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

export function extractMeaningfulTokens(rawQuery: string): string[] {
  const normalized = normalizeAssistantText(rawQuery);
  return normalized
    .split(" ")
    .filter((token) => token.length > 0 && !STOP_WORDS.has(token));
}

export function findMatchingCategory(rawQuery: string): string | null {
  const { categories } = getAssistantCatalog();
  const tokens = extractMeaningfulTokens(rawQuery);
  if (tokens.length === 0) return null;

  const joined = tokens.join(" ");
  if (CATEGORY_ALIASES[joined] && categories.includes(CATEGORY_ALIASES[joined])) {
    return CATEGORY_ALIASES[joined];
  }

  let bestCategory: string | null = null;
  let bestScore = 0;

  for (const category of categories) {
    const normCat = normalizeAssistantText(category);
    if (joined === normCat || normCat === `${joined}s` || `${normCat}s` === joined) {
      return category;
    }

    const catTokens = normCat.split(" ").filter((t) => t.length > 2);
    let matches = 0;
    for (const qt of tokens) {
      if (qt.length < 3) continue;
      if (catTokens.some((ct) => ct === qt || ct.startsWith(qt) || qt.startsWith(ct) || levenshtein(qt, ct) <= 1)) {
        matches += 1;
      }
    }

    if (matches > 0 && matches === tokens.length && matches > bestScore) {
      bestScore = matches;
      bestCategory = category;
    }
  }

  return bestCategory;
}

function scoreItem(item: AssistantItem, queryTokens: string[], cleanPhrase: string): number {
  if (queryTokens.length === 0) return 0;

  let score = 0;
  let matchedCount = 0;

  if (cleanPhrase.length >= 3 && item.normalizedText.includes(cleanPhrase)) {
    score += 45;
  }

  for (const qt of queryTokens) {
    let tokenBest = 0;
    for (const it of item.tokens) {
      if (it === qt) {
        tokenBest = Math.max(tokenBest, 24);
      } else if (qt.length >= 3 && it.startsWith(qt)) {
        tokenBest = Math.max(tokenBest, 16);
      } else if (qt.length >= 4 && it.includes(qt)) {
        tokenBest = Math.max(tokenBest, 12);
      } else if (qt.length >= 4) {
        const dist = levenshtein(qt, it);
        const maxAllowed = qt.length >= 7 ? 2 : 1;
        if (dist <= maxAllowed) {
          tokenBest = Math.max(tokenBest, dist === 1 ? 14 : 9);
        }
      }
    }

    if (tokenBest > 0) {
      matchedCount += 1;
      score += tokenBest;
    }
  }

  if (matchedCount === 0) return 0;

  // Penaliza coincidencias parciales cuando el usuario especificó varios términos concretos.
  const coverage = matchedCount / queryTokens.length;
  if (queryTokens.length >= 2 && coverage < 0.5) {
    return 0;
  }

  score += Math.round(coverage * 20);
  if (item.hasValidPrice) score += 2;
  return score;
}

export function searchCatalogItems(rawQuery: string, limit = 6): AssistantItem[] {
  const { items } = getAssistantCatalog();
  const queryTokens = extractMeaningfulTokens(rawQuery);
  if (queryTokens.length === 0) return [];

  const cleanPhrase = queryTokens.join(" ");
  const scored: Array<{ item: AssistantItem; score: number }> = [];

  for (const item of items) {
    const score = scoreItem(item, queryTokens, cleanPhrase);
    if (score >= 16) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.descripcion.localeCompare(b.item.descripcion));
  return scored.slice(0, limit).map((entry) => entry.item);
}

export interface CategoryPageResult {
  items: AssistantItem[];
  total: number;
  hasMore: boolean;
}

export function getItemsByCategory(
  category: string,
  limit = 8,
  offset = 0
): CategoryPageResult {
  const { items } = getAssistantCatalog();
  const filtered = items
    .filter((item) => item.categoria === category)
    .sort((a, b) => Number(b.hasValidPrice) - Number(a.hasValidPrice));

  const page = filtered.slice(offset, offset + limit);
  return {
    items: page,
    total: filtered.length,
    hasMore: offset + page.length < filtered.length,
  };
}

/** Detecta si una consulta menciona explícitamente una categoría (incluso acompañada de filtros como "económico" o presupuesto). */
export function findCategoryMention(rawQuery: string): string | null {
  const exact = findMatchingCategory(rawQuery);
  if (exact) return exact;

  const { categories } = getAssistantCatalog();
  const tokens = extractMeaningfulTokens(rawQuery);

  for (const token of tokens) {
    if (CATEGORY_ALIASES[token] && categories.includes(CATEGORY_ALIASES[token])) {
      return CATEGORY_ALIASES[token];
    }
    const exactCat = categories.find((c) => normalizeAssistantText(c) === token);
    if (exactCat) return exactCat;

    for (const category of categories) {
      const normCat = normalizeAssistantText(category);
      if (token.length >= 4 && normCat.split(" ").some((ct) => ct === token || ct.startsWith(token))) {
        return category;
      }
    }
  }

  return null;
}

export function getPromoItems(limit = 6): AssistantItem[] {
  const { items } = getAssistantCatalog();
  return items
    .filter((item) => /\b(promo|promocion|obsequio|gratis)\b/i.test(item.normalizedText))
    .sort((a, b) => Number(b.hasValidPrice) - Number(a.hasValidPrice))
    .slice(0, limit);
}

export function getBudgetItems(options: {
  maxPrice?: number;
  minPrice?: number;
  mode?: SaleMode;
  category?: string | null;
  sort?: "asc" | "desc";
  limit?: number;
}): AssistantItem[] {
  const { items } = getAssistantCatalog();
  const mode = options.mode ?? "unidad";
  const sort = options.sort ?? "asc";
  const limit = options.limit ?? 6;

  const filtered = items.filter((item) => {
    if (!item.hasValidPrice) return false;
    if (options.category && item.categoria !== options.category) return false;
    const price = mode === "caja" ? item.precioCaja : item.precioUnidad;
    if (options.maxPrice !== undefined && price > options.maxPrice) return false;
    if (options.minPrice !== undefined && price < options.minPrice) return false;
    return true;
  });

  filtered.sort((a, b) => {
    const pa = mode === "caja" ? a.precioCaja : a.precioUnidad;
    const pb = mode === "caja" ? b.precioCaja : b.precioUnidad;
    return sort === "asc" ? pa - pb : pb - pa;
  });

  return filtered.slice(0, limit);
}

export function getEventRecommendationItems(kind: "fiesta" | "regalo", limit = 6): AssistantItem[] {
  const { items } = getAssistantCatalog();
  const priced = items.filter((i) => i.hasValidPrice);

  if (kind === "regalo") {
    const preferredCategories = new Set(["WHISKY", "RONES", "CREMAS", "ESPUMANTE"]);
    return priced
      .filter((i) => preferredCategories.has(i.categoria) && i.precioUnidad >= 12)
      .sort((a, b) => b.precioUnidad - a.precioUnidad)
      .slice(0, limit);
  }

  // Para fiesta/reunión, toma 1 opción representativa de categorías clave de celebración.
  const picks: AssistantItem[] = [];
  const patterns = [
    /cerveza polar lata 355/,
    /ron cacique 0\.75/,
    /carorena.*1\.75/,
    /cartujo 1l/,
    /ron barrica 40/,
    /absolut 0\.75/,
  ];

  for (const pat of patterns) {
    const found = priced.find((i) => pat.test(i.normalizedText) && !picks.some((p) => p.id === i.id));
    if (found) picks.push(found);
  }

  return picks.slice(0, limit);
}

// Motor de búsqueda tolerante a errores tipográficos, presentaciones y categorías.

import { getAssistantCatalog, normalizeAssistantText } from "./catalogAdapter";
import type { AssistantItem } from "./types";

const STOP_WORDS = new Set([
  "hola", "buenas", "buenos", "dias", "tardes", "noches", "por", "favor", "porfa",
  "cuanto", "cuesta", "costaria", "sale", "salen", "vale", "valen", "precio", "precios",
  "tienen", "tienes", "tiene", "hay", "disponible", "disponibles", "disponibilidad",
  "quiero", "quisiera", "necesito", "busco", "dame", "deme", "ponme", "agrega", "agregar",
  "cotiza", "cotizar", "cotizame", "pedido", "pedir", "comprar", "llevo", "llevar",
  "de", "del", "la", "el", "los", "las", "un", "una", "unos", "unas", "para", "con", "en",
  "caja", "cajas", "cj", "unidad", "unidades", "und", "botella", "botellas", "bot",
  "lata", "latas", "ver", "mostrar", "muestrame", "cuales", "que", "tienen", "lista",
  "info", "informacion", "sobre", "me", "puedes", "dar", "son", "esta", "estan",
]);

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

export function getItemsByCategory(category: string, limit = 8): AssistantItem[] {
  const { items } = getAssistantCatalog();
  return items.filter((item) => item.categoria === category).slice(0, limit);
}

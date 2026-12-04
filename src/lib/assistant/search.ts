// Motor de búsqueda estricto por atributos reales del catálogo (tipo, envase, marca, tamaño y pureza).

import { getAssistantCatalog, normalizeAssistantText } from "./catalogAdapter";
import type { AssistantItem, ProductEnvase, ProductType, SaleMode } from "./types";

const STOP_WORDS = new Set([
  "hola", "buenas", "buen", "buenos", "dia", "dias", "tardes", "noches", "gracias", "muchas",
  "por", "favor", "porfa", "porfavor", "disculpa", "saludos", "bendiciones", "chao", "adios",
  "excelente", "perfecto", "chevere", "fino", "genial", "listo", "ok", "vale", "dale", "bueno", "claro",
  "amigo", "amiga", "pana", "jefe", "hermano", "mano", "bro", "chamo", "mio", "mia",
  "hoy", "ayer", "manana", "ahora", "ahorita", "tarde", "temprano", "noche",
  "a", "al", "como", "cuanto", "cuando", "cuesta", "costaria", "sale", "salen", "vale", "valen",
  "precio", "precios", "mayor", "detal", "tienen", "tienes", "tiene", "tendra", "tendran",
  "hay", "disponible", "disponibles", "disponibilidad", "manejan", "venden", "trabajan", "trabaja",
  "atienden", "atiende", "laboran", "abren", "abre", "abierto", "abierta", "abiertos", "abiertas",
  "cierran", "cierra", "cerrado", "cerrada", "cerrados", "cerradas", "hora", "horas", "horario", "horarios",
  "delivery", "envio", "envios", "despacho", "domicilio", "retiro", "tienda", "ubicacion", "direccion",
  "trujillo", "valera", "carvajal", "bocono", "pampan", "pampanito", "motatan", "escucque", "betijoque",
  "pago", "pagos", "pagar", "aceptan", "acepta", "reciben", "recibe", "toman", "usan",
  "efectivo", "cashea", "divisas", "transferencia", "movil", "bcv", "tasa",
  "quiero", "quisiera", "queria", "necesito", "busco", "buscando", "ando", "estoy", "voy",
  "dame", "deme", "dime", "decime", "pasame", "tirame", "ponme", "agrega", "agregar",
  "mamarme", "mamar", "beber", "beberme", "tomar", "tomarme", "echarme", "pegarme", "rumba", "rumbear",
  "loco", "loca", "bicha", "bicho", "vaina", "cosa", "cuestion", "tema", "asunto", "vez",
  "cotiza", "cotizar", "cotizame", "cotizacion",
  "pedido", "pedir", "comprar", "llevo", "llevar", "saber", "si", "no", "nada", "ninguno", "ninguna",
  "tambien", "ademas", "aparte", "otro", "otra", "and", "y", "mas", "tan", "muy", "bien",
  "de", "del", "la", "el", "los", "las", "un", "una", "unos", "unas", "para", "con", "en", "o", "hasta",
  "caja", "cajas", "cj", "bulto", "bultos", "unidad", "unidades", "und", "suelta", "sueltas",
  "ver", "mostrar", "muestrame", "cuales", "cual", "que", "lista",
  "info", "informacion", "sobre", "me", "puedes", "dar", "son", "es", "esta", "estan",
  "ese", "esa", "eso", "este", "esto", "aqui", "alla", "donde", "quien", "marca", "marcas", "tipo",
]);

const ENVASE_WORDS = new Set([
  "lata", "latas", "botella", "botellas", "bot", "retornable", "retornables", "ret",
  "cajetilla", "cajetillas", "empaque", "empaques", "paquete", "paquetes", "desechable",
]);

const TYPE_ONLY_WORDS = new Set([
  "cerveza", "cervezas", "birra", "birras", "curda", "curdas",
  "agua", "aguas", "soda", "sodas", "energizante", "energizantes", "hidratante", "hidratantes",
  "malta", "maltas", "ron", "rones", "whisky", "whiskys", "whiskies", "wisky", "whiski",
  "whiskey", "wiskey", "guisky", "brandy", "brandys", "brandies",
  "aguardiente", "aguardientes", "guaro", "guaros", "anis", "anises",
  "cocuy", "cocuyes", "vino", "vinos", "sangria", "sangrias",
  "espumante", "espumantes", "champana", "champagne", "vodka", "vodkas",
  "ginebra", "ginebras", "gin", "tequila", "tequilas", "agave",
  "crema", "cremas", "licor", "licores", "dulce", "dulces",
  "mezclador", "mezcladores", "cigarro", "cigarros", "cigarrillo", "cigarrillos",
  "chocolate", "chocolates", "cafe", "cafes", "condimento", "condimentos", "salsa", "salsas",
  "caramelo", "caramelos", "bebida", "bebidas", "preparada", "preparadas", "ice",
]);

const CATEGORY_ALIASES: Record<string, string> = {
  birra: "CERVEZAS",
  birras: "CERVEZAS",
  curda: "CERVEZAS",
  curdas: "CERVEZAS",
  cerveza: "CERVEZAS",
  cervezas: "CERVEZAS",
  ice: "BEBIDAS ICE",
  "bebidas ice": "BEBIDAS ICE",
  "bebida ice": "BEBIDAS ICE",
  agua: "AGUAS",
  aguas: "AGUAS",
  soda: "SODAS",
  sodas: "SODAS",
  energizante: "ENERGIZANTES",
  energizantes: "ENERGIZANTES",
  malta: "MALTAS",
  maltas: "MALTAS",
  ron: "RONES",
  rones: "RONES",
  "licor de ron": "LICORES DE RON",
  "licores de ron": "LICORES DE RON",
  whisky: "WHISKY",
  whiski: "WHISKY",
  wisky: "WHISKY",
  wiski: "WHISKY",
  whiskey: "WHISKY",
  wiskey: "WHISKY",
  guisky: "WHISKY",
  whiskys: "WHISKY",
  whiskies: "WHISKY",
  "licor de whisky": "LICORES DE WHISKY",
  "licores de whisky": "LICORES DE WHISKY",
  brandy: "LICORES DE BRANDY",
  brandys: "LICORES DE BRANDY",
  "licor de brandy": "LICORES DE BRANDY",
  "licores de brandy": "LICORES DE BRANDY",
  aguardiente: "AGUARDIENTES",
  aguardientes: "AGUARDIENTES",
  guaro: "AGUARDIENTES",
  anis: "ANIS",
  cocuy: "COCUY",
  cocuyes: "COCUY",
  vino: "VINOS",
  vinos: "VINOS",
  sangria: "SANGRIAS",
  sangrias: "SANGRIAS",
  espumante: "ESPUMANTE",
  espumantes: "ESPUMANTE",
  champana: "ESPUMANTE",
  vodka: "VODKA",
  vodkas: "VODKA",
  gin: "GINEBRAS",
  ginebra: "GINEBRAS",
  ginebras: "GINEBRAS",
  tequila: "TEQUILAS",
  tequilas: "TEQUILAS",
  agave: "LICORES DE AGAVE",
  "licor de agave": "LICORES DE AGAVE",
  "licores de agave": "LICORES DE AGAVE",
  crema: "CREMAS",
  cremas: "CREMAS",
  "licor dulce": "LICORES DULCES",
  "licores dulces": "LICORES DULCES",
  mezclador: "MEZCLADORES",
  mezcladores: "MEZCLADORES",
  cigarro: "CIGARROS",
  cigarros: "CIGARROS",
  cigarrillo: "CIGARROS",
  cigarrillos: "CIGARROS",
  chocolate: "CHOCOLATES",
  chocolates: "CHOCOLATES",
  cafe: "CAFES",
  cafes: "CAFES",
  condimento: "CONDIMENTOS",
  condimentos: "CONDIMENTOS",
  caramelo: "CARAMELOS",
  caramelos: "CARAMELOS",
};

const MULTI_WORD_TYPE_RULES: Array<[RegExp, ProductType]> = [
  [/\blicor(?:es)?\s+de\s+ron\b/, "licor_de_ron"],
  [/\blicor(?:es)?\s+de\s+(?:whisky|wisky|whiski|whiskey)\b/, "licor_de_whisky"],
  [/\blicor(?:es)?\s+de\s+brandy\b/, "licor_de_brandy"],
  [/\blicor(?:es)?\s+de\s+agave\b/, "licor_de_agave"],
  [/\blicor(?:es)?\s+dulces?\b/, "licor_dulce"],
  [/\bbebidas?\s+(?:ice|preparadas?)\b/, "bebida_ice"],
];

const SINGLE_WORD_TYPE_MAP: Record<string, ProductType> = {
  cerveza: "cerveza",
  cervezas: "cerveza",
  birra: "cerveza",
  birras: "cerveza",
  curda: "cerveza",
  curdas: "cerveza",
  agua: "agua",
  aguas: "agua",
  soda: "soda",
  sodas: "soda",
  aguakina: "soda",
  energizante: "energizante",
  energizantes: "energizante",
  hidratante: "energizante",
  hidratantes: "energizante",
  gatorade: "energizante",
  malta: "malta",
  maltas: "malta",
  ron: "ron",
  rones: "ron",
  whisky: "whisky",
  whiskys: "whisky",
  whiskies: "whisky",
  wisky: "whisky",
  whiski: "whisky",
  wiski: "whisky",
  whiskey: "whisky",
  wiskey: "whisky",
  guisky: "whisky",
  brandy: "licor_de_brandy",
  brandys: "licor_de_brandy",
  brandies: "licor_de_brandy",
  aguardiente: "aguardiente",
  aguardientes: "aguardiente",
  guaro: "aguardiente",
  guaros: "aguardiente",
  anis: "anis",
  anises: "anis",
  cocuy: "cocuy",
  cocuyes: "cocuy",
  vino: "vino",
  vinos: "vino",
  sangria: "sangria",
  sangrias: "sangria",
  espumante: "espumante",
  espumantes: "espumante",
  champana: "espumante",
  champagne: "espumante",
  vodka: "vodka",
  vodkas: "vodka",
  ginebra: "ginebra",
  ginebras: "ginebra",
  gin: "ginebra",
  tequila: "tequila",
  tequilas: "tequila",
  agave: "licor_de_agave",
  crema: "crema",
  cremas: "crema",
  ponche: "crema",
  ponches: "crema",
  mezclador: "mezclador",
  mezcladores: "mezclador",
  granadina: "mezclador",
  jarabe: "mezclador",
  cigarro: "cigarro",
  cigarros: "cigarro",
  cigarrillo: "cigarro",
  cigarrillos: "cigarro",
  chocolate: "chocolate",
  chocolates: "chocolate",
  cafe: "cafe",
  cafes: "cafe",
  condimento: "condimento",
  condimentos: "condimento",
  tabasco: "condimento",
  salsa: "condimento",
  caramelo: "caramelo",
  caramelos: "caramelo",
  freegeels: "caramelo",
  ice: "bebida_ice",
};

const COMPOUND_COUNTERPART: Partial<Record<ProductType, { tipo: ProductType; label: string }>> = {
  ron: { tipo: "licor_de_ron", label: "Licores de Ron" },
  whisky: { tipo: "licor_de_whisky", label: "Licores de Whisky" },
  tequila: { tipo: "licor_de_agave", label: "Licores de Agave" },
};

export const TYPE_DISPLAY_LABELS: Record<ProductType, string> = {
  cerveza: "Cervezas",
  bebida_ice: "Bebidas Ice",
  agua: "Aguas",
  soda: "Sodas",
  energizante: "Energizantes",
  malta: "Maltas",
  ron: "Rones",
  licor_de_ron: "Licores de Ron",
  whisky: "Whiskies",
  licor_de_whisky: "Licores de Whisky",
  licor_de_brandy: "Licores de Brandy",
  aguardiente: "Aguardientes",
  anis: "Anís",
  cocuy: "Cocuy",
  vino: "Vinos",
  sangria: "Sangrías",
  espumante: "Espumantes",
  vodka: "Vodkas",
  ginebra: "Ginebras",
  tequila: "Tequilas",
  licor_de_agave: "Licores de Agave",
  crema: "Cremas",
  licor_dulce: "Licores Dulces",
  mezclador: "Mezcladores",
  cigarro: "Cigarros",
  chocolate: "Chocolates",
  cafe: "Cafés",
  condimento: "Condimentos",
  caramelo: "Caramelos",
  otro: "Otros",
};

export const ENVASE_DISPLAY_LABELS: Record<ProductEnvase, string> = {
  lata: "lata",
  botella: "botella",
  botella_retornable: "botella retornable",
  cajetilla: "cajetilla",
  empaque: "empaque",
  otro: "otra presentación",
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

export interface QueryAttributeFilters {
  requestedTipo?: ProductType;
  askedPureBrandy: boolean;
  requestedEnvase?: ProductEnvase;
  brandTokens: string[];
}

export function extractQueryFilters(rawQuery: string): QueryAttributeFilters {
  const normalized = normalizeAssistantText(rawQuery);
  let requestedTipo: ProductType | undefined;
  let askedPureBrandy = false;

  for (const [pattern, tipo] of MULTI_WORD_TYPE_RULES) {
    if (pattern.test(normalized)) {
      requestedTipo = tipo;
      break;
    }
  }

  const tokens = extractMeaningfulTokens(rawQuery);
  if (!requestedTipo) {
    for (const token of tokens) {
      if (SINGLE_WORD_TYPE_MAP[token]) {
        requestedTipo = SINGLE_WORD_TYPE_MAP[token];
        if (/^brandy/.test(token)) askedPureBrandy = true;
        break;
      }
    }
  }

  let requestedEnvase: ProductEnvase | undefined;
  if (/\b(retornables?|ret)\b/.test(normalized)) {
    requestedEnvase = "botella_retornable";
  } else if (/\b(latas?)\b/.test(normalized)) {
    requestedEnvase = "lata";
  } else if (/\b(botellas?)\b/.test(normalized)) {
    requestedEnvase = "botella";
  } else if (/\b(cajetillas?)\b/.test(normalized)) {
    requestedEnvase = "cajetilla";
  } else if (/\b(empaques?|paquetes?|bolsas?)\b/.test(normalized)) {
    requestedEnvase = "empaque";
  }

  // Conserva nombres propios de productos aunque coincidan con palabra clave (ej. "gatorade", "tabasco", "granadina", "freegeels").
  const keepAsBrand = new Set(["gatorade", "tabasco", "granadina", "jarabe", "freegeels", "aguakina", "ponche"]);
  const brandTokens = tokens.filter((t) => {
    if (ENVASE_WORDS.has(t)) return false;
    if (TYPE_ONLY_WORDS.has(t) && !keepAsBrand.has(t)) return false;
    return true;
  });

  return { requestedTipo, askedPureBrandy, requestedEnvase, brandTokens };
}

function matchesEnvase(item: AssistantItem, requestedEnvase: ProductEnvase): boolean {
  if (requestedEnvase === "botella") {
    return item.envase === "botella" || item.envase === "botella_retornable";
  }
  return item.envase === requestedEnvase;
}

export function selectRepresentativeSlice(items: AssistantItem[], limit = 6): AssistantItem[] {
  const sorted = [...items].sort((a, b) => {
    if (a.hasValidPrice !== b.hasValidPrice) return Number(b.hasValidPrice) - Number(a.hasValidPrice);
    if (a.precioUnidad !== b.precioUnidad) return a.precioUnidad - b.precioUnidad;
    return a.descripcion.localeCompare(b.descripcion);
  });

  if (sorted.length <= limit) return sorted;

  const priced = sorted.filter((i) => i.hasValidPrice);
  const source = priced.length >= limit ? priced : sorted;
  const picks: AssistantItem[] = [];
  const used = new Set<number>();

  for (let i = 0; i < limit; i++) {
    const idx = Math.round((i * (source.length - 1)) / (limit - 1));
    if (!used.has(idx)) {
      used.add(idx);
      picks.push(source[idx]);
    }
  }

  return picks;
}

function scoreBrandTokens(
  item: AssistantItem,
  brandTokens: string[],
  cleanPhrase: string,
  allowPartialLongPhrase = false
): { score: number; matchedCount: number } {
  if (brandTokens.length === 0) return { score: 0, matchedCount: 0 };

  let score = 0;
  let matchedCount = 0;

  if (cleanPhrase.length >= 3 && item.normalizedText.includes(cleanPhrase)) {
    score += 45;
  }

  for (const qt of brandTokens) {
    let tokenBest = 0;
    for (const it of item.tokens) {
      if (it === qt) {
        tokenBest = Math.max(tokenBest, 24);
      } else if (qt.length >= 3 && it.startsWith(qt)) {
        tokenBest = Math.max(tokenBest, 16);
      } else if (qt.length >= 5 && it.includes(qt)) {
        tokenBest = Math.max(tokenBest, 12);
      } else if (qt.length >= 5 && it.length >= 5) {
        const dist = levenshtein(qt, it);
        const maxAllowed = qt.length >= 8 ? 2 : 1;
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

  if (matchedCount === 0) return { score: 0, matchedCount: 0 };

  const coverage = matchedCount / brandTokens.length;
  if (!allowPartialLongPhrase && brandTokens.length >= 2 && coverage < 0.5) {
    return { score: 0, matchedCount: 0 };
  }
  if (allowPartialLongPhrase && score < 24) {
    return { score: 0, matchedCount: 0 };
  }

  score += Math.round(coverage * 20);
  if (item.hasValidPrice) score += 2;
  return { score, matchedCount };
}

function rankItemsByBrand(
  pool: AssistantItem[],
  brandTokens: string[],
  limit: number
): { items: AssistantItem[]; maxMatched: number; maxScore: number } {
  const cleanPhrase = brandTokens.join(" ");
  let scored: Array<{ item: AssistantItem; score: number; matchedCount: number }> = [];

  for (const item of pool) {
    const detail = scoreBrandTokens(item, brandTokens, cleanPhrase, false);
    if (detail.score >= 18) {
      scored.push({ item, score: detail.score, matchedCount: detail.matchedCount });
    }
  }

  if (scored.length === 0 && brandTokens.length >= 3) {
    for (const item of pool) {
      const detail = scoreBrandTokens(item, brandTokens, cleanPhrase, true);
      if (detail.score >= 28) {
        scored.push({ item, score: detail.score, matchedCount: detail.matchedCount });
      }
    }
  }

  if (scored.length === 0) return { items: [], maxMatched: 0, maxScore: 0 };

  const maxMatched = Math.max(...scored.map((s) => s.matchedCount));
  const maxScore = Math.max(...scored.map((s) => s.score));

  if (maxMatched >= 2) {
    scored = scored.filter((s) => s.matchedCount === maxMatched);
  } else if (maxScore >= 40) {
    scored = scored.filter((s) => s.score >= maxScore - 15);
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.item.precioUnidad - b.item.precioUnidad;
  });

  return {
    items: scored.slice(0, limit).map((s) => s.item),
    maxMatched,
    maxScore,
  };
}

function buildSecondaryEconomicalNote(items: AssistantItem[], tipo?: ProductType): string | undefined {
  if (!tipo) return undefined;
  const counterpart = COMPOUND_COUNTERPART[tipo];
  if (!counterpart) return undefined;

  const counterpartPriced = items.filter(
    (i) => i.tipoProducto === counterpart.tipo && i.hasValidPrice
  );
  if (counterpartPriced.length === 0) return undefined;

  const minUnit = Math.min(...counterpartPriced.map((i) => i.precioUnidad));
  return `También contamos con opciones más económicas en *${counterpart.label}* (desde $${minUnit.toFixed(
    2
  )} la unidad) por si te interesan.`;
}

export interface StrictSearchResult {
  items: AssistantItem[];
  totalMatches: number;
  requestedTipo?: ProductType;
  requestedEnvase?: ProductEnvase;
  brandTokens: string[];
  isRepresentativeSlice: boolean;
  secondaryNote?: string;
  compoundClarification?: string;
  missingBrandInTipo?: ProductType;
  missingEnvaseCombination?: {
    subjectLabel: string;
    requestedEnvase: ProductEnvase;
    availableEnvases: ProductEnvase[];
    alternatives: AssistantItem[];
  };
}

export function strictSearchCatalog(rawQuery: string, limit = 6): StrictSearchResult {
  const { items } = getAssistantCatalog();
  const filters = extractQueryFilters(rawQuery);
  const { requestedTipo, askedPureBrandy, requestedEnvase, brandTokens } = filters;

  // 1. Filtrado estricto por tipo_producto si fue solicitado
  let pool = requestedTipo
    ? items.filter((item) => item.tipoProducto === requestedTipo)
    : items;

  // 2. Si pidió tipo + envase (ej. "whisky en lata"), validar combinación antes de devolver nada
  if (requestedEnvase) {
    const poolWithEnvase = pool.filter((item) => matchesEnvase(item, requestedEnvase));
    if (poolWithEnvase.length === 0 && pool.length > 0 && requestedTipo) {
      const availableEnvases = Array.from(new Set(pool.map((i) => i.envase)));
      const alternatives = selectRepresentativeSlice(pool, limit);
      return {
        items: alternatives,
        totalMatches: pool.length,
        requestedTipo,
        requestedEnvase,
        brandTokens,
        isRepresentativeSlice: pool.length > alternatives.length,
        missingEnvaseCombination: {
          subjectLabel: TYPE_DISPLAY_LABELS[requestedTipo],
          requestedEnvase,
          availableEnvases,
          alternatives,
        },
      };
    }
    pool = poolWithEnvase;
  }

  // 3. Sin tokens de marca (ej. "cerveza", "ron", "whisky en botella", "en lata")
  if (brandTokens.length === 0) {
    if (!requestedTipo && !requestedEnvase) {
      return {
        items: [],
        totalMatches: 0,
        brandTokens,
        isRepresentativeSlice: false,
      };
    }

    const selected = selectRepresentativeSlice(pool, limit);
    return {
      items: selected,
      totalMatches: pool.length,
      requestedTipo,
      requestedEnvase,
      brandTokens,
      isRepresentativeSlice: pool.length > selected.length,
      secondaryNote: buildSecondaryEconomicalNote(items, requestedTipo),
      compoundClarification: askedPureBrandy
        ? "En brandy trabajamos con la línea de *Licores de Brandy* (desde $2.62 la unidad):"
        : undefined,
    };
  }

  // 4. Búsqueda por marca/tamaño dentro del pool estrictamente filtrado
  const primaryMatch = rankItemsByBrand(pool, brandTokens, limit);

  // 5. Si pidió "ron cinco estrellas" o "whisky gold member", verificar si la línea económica tiene mejor coincidencia exacta de marca
  if (requestedTipo && COMPOUND_COUNTERPART[requestedTipo]) {
    const counterpart = COMPOUND_COUNTERPART[requestedTipo]!;
    let compoundPool = items.filter((i) => i.tipoProducto === counterpart.tipo);
    if (requestedEnvase) {
      compoundPool = compoundPool.filter((i) => matchesEnvase(i, requestedEnvase));
    }
    const compoundMatch = rankItemsByBrand(compoundPool, brandTokens, limit);
    if (
      compoundMatch.items.length > 0 &&
      (primaryMatch.items.length === 0 ||
        compoundMatch.maxMatched > primaryMatch.maxMatched ||
        (compoundMatch.maxMatched === primaryMatch.maxMatched && compoundMatch.maxScore > primaryMatch.maxScore))
    ) {
      return {
        items: compoundMatch.items,
        totalMatches: compoundMatch.items.length,
        requestedTipo: counterpart.tipo,
        requestedEnvase,
        brandTokens,
        isRepresentativeSlice: false,
        compoundClarification: `Ese producto pertenece a la línea económica de *${counterpart.label}*:`,
      };
    }
  }

  if (primaryMatch.items.length > 0) {
    return {
      items: primaryMatch.items,
      totalMatches: primaryMatch.items.length,
      requestedTipo,
      requestedEnvase,
      brandTokens,
      isRepresentativeSlice: false,
      compoundClarification:
        askedPureBrandy && requestedTipo === "licor_de_brandy"
          ? "Este producto pertenece a nuestra línea de *Licores de Brandy*:"
          : undefined,
    };
  }

  // 6. Si pidió marca específica dentro de un tipo y esa marca no existe (ej. "cerveza regional")
  if (requestedTipo) {
    const sameTypeAlternatives = selectRepresentativeSlice(pool, limit);
    return {
      items: sameTypeAlternatives,
      totalMatches: pool.length,
      requestedTipo,
      requestedEnvase,
      brandTokens,
      isRepresentativeSlice: pool.length > sameTypeAlternatives.length,
      missingBrandInTipo: requestedTipo,
    };
  }

  // 7. Si pidió marca + envase inexistente sin decir tipo (ej. "cacique en lata")
  if (requestedEnvase) {
    const withoutEnvase = rankItemsByBrand(items, brandTokens, limit);
    if (withoutEnvase.items.length > 0) {
      const availableEnvases = Array.from(new Set(withoutEnvase.items.map((i) => i.envase)));
      return {
        items: withoutEnvase.items,
        totalMatches: withoutEnvase.items.length,
        requestedEnvase,
        brandTokens,
        isRepresentativeSlice: false,
        missingEnvaseCombination: {
          subjectLabel: withoutEnvase.items[0].marca,
          requestedEnvase,
          availableEnvases,
          alternatives: withoutEnvase.items,
        },
      };
    }
  }

  return {
    items: [],
    totalMatches: 0,
    requestedTipo,
    requestedEnvase,
    brandTokens,
    isRepresentativeSlice: false,
  };
}

export function searchCatalogItems(rawQuery: string, limit = 6): AssistantItem[] {
  const result = strictSearchCatalog(rawQuery, limit);
  if (result.missingBrandInTipo || result.missingEnvaseCombination) {
    return [];
  }
  return result.items;
}

export function hasStrongProductMatch(rawQuery: string): boolean {
  const res = strictSearchCatalog(rawQuery, 6);
  if (res.missingBrandInTipo || res.missingEnvaseCombination) return false;
  return res.items.length > 0;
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
      if (
        catTokens.some(
          (ct) =>
            ct === qt ||
            (qt.length >= 5 && (ct.startsWith(qt) || qt.startsWith(ct) || levenshtein(qt, ct) <= 1))
        )
      ) {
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
      if (token.length >= 5 && normCat.split(" ").some((ct) => ct === token || ct.startsWith(token))) {
        return category;
      }
    }
  }

  return null;
}

export interface CategoryPageResult {
  items: AssistantItem[];
  total: number;
  hasMore: boolean;
}

export function getItemsByCategory(
  category: string,
  limit = 6,
  offset = 0
): CategoryPageResult {
  const { items } = getAssistantCatalog();
  const filtered = items
    .filter((item) => item.categoria === category)
    .sort((a, b) => {
      if (a.hasValidPrice !== b.hasValidPrice) return Number(b.hasValidPrice) - Number(a.hasValidPrice);
      return a.precioUnidad - b.precioUnidad;
    });

  if (offset === 0 && filtered.length > limit) {
    return {
      items: selectRepresentativeSlice(filtered, limit),
      total: filtered.length,
      hasMore: true,
    };
  }

  const page = filtered.slice(offset, offset + limit);
  return {
    items: page,
    total: filtered.length,
    hasMore: offset + page.length < filtered.length,
  };
}

export function getPromoItems(limit = 6): AssistantItem[] {
  const { items } = getAssistantCatalog();
  return items
    .filter((item) => /\b(promo|promocion|obsequio|gratis)\b/i.test(item.normalizedText))
    .sort((a, b) => a.precioUnidad - b.precioUnidad)
    .slice(0, limit);
}

const NON_ALCOHOLIC_BUDGET_EXCLUDES = new Set([
  "CARAMELOS",
  "CHOCOLATES",
  "CAFES",
  "CONDIMENTOS",
  "AGUAS",
  "ENERGIZANTES",
  "SODAS",
  "MALTAS",
  "MEZCLADORES",
]);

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
    if (!options.category && sort === "asc" && NON_ALCOHOLIC_BUDGET_EXCLUDES.has(item.categoria)) {
      return false;
    }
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
    const preferredTypes = new Set<ProductType>(["whisky", "ron", "crema", "espumante"]);
    return priced
      .filter((i) => preferredTypes.has(i.tipoProducto) && i.precioUnidad >= 12)
      .sort((a, b) => a.precioUnidad - b.precioUnidad)
      .slice(-limit);
  }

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

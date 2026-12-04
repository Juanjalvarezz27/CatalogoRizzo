// Motor conversacional local del asistente: intenciones, extracción de pedidos y respuestas fluidas.

import {
  ASSISTANT_BUSINESS_RULES,
  BUSINESS_CONFIG,
  buildDirectWhatsAppUrl,
} from "@/config/business";
import { getAssistantCatalog, normalizeAssistantText } from "./catalogAdapter";
import { buildQuoteSummary, formatUsd, type CartDraftItem } from "./quoteEngine";
import { findMatchingCategory, getItemsByCategory, searchCatalogItems } from "./search";
import type {
  AssistantItem,
  ChatMessage,
  QuickChip,
  SaleMode,
  SuggestedProductAction,
} from "./types";

const SPANISH_NUMBERS: Record<string, number> = {
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  doce: 12,
};

const ORDER_ACTION_REGEX =
  /\b(quiero|quisiera|dame|deme|ponme|agrega|agregar|anade|llevo|llevar|necesito|cotizame|pedir|comprar)\b/i;

const BOX_MODE_REGEX = /\b(cajas?|cj|bultos?|paquetes?)\b/i;
const UNIT_MODE_REGEX = /\b(unidad(?:es)?|und|botellas?|latas?|litros?|sueltas?)\b/i;

export interface EngineResult {
  botMessage: ChatMessage;
  updatedCart: CartDraftItem[];
}

function createId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getDefaultChips(hasItems: boolean): QuickChip[] {
  if (hasItems) {
    return [
      { label: "Ver resumen y enviar", query: "Ver resumen de mi pedido" },
      { label: "Ver categorías", query: "Ver categorías" },
      { label: "Rones", query: "Rones" },
      { label: "Whisky", query: "Whisky" },
    ];
  }

  return [
    { label: "Ver categorías", query: "Ver categorías" },
    { label: "Rones", query: "Rones" },
    { label: "Whisky", query: "Whisky" },
    { label: "Cervezas", query: "Cervezas" },
  ];
}

export function createWelcomeMessage(hasItems = false): ChatMessage {
  const { lista } = getAssistantCatalog();
  return {
    id: createId(),
    sender: "bot",
    timestamp: Date.now(),
    text: `¡Hola! Bienvenido a *${BUSINESS_CONFIG.name}*.\n\nEstoy aquí para ayudarte con precios (${lista}), presentaciones por caja o unidad y armar tu cotización lista para enviar por WhatsApp.\n\nPuedes escribir lo que buscas (ej: *"2 cajas de Cacique 0.75 y 1 Polar lata"*) o elegir una opción:`,
    chips: getDefaultChips(hasItems),
  };
}

function detectUnconfiguredOperationalQuery(
  rawQuery: string,
  normalized: string
): { reply: string; directAction?: { label: string; url: string } } | null {
  const asksOperational =
    /\b(horario|horarios|hora|horas|abren|cierran|abierto|atienden|delivery|envio|envios|despacho|domicilio|llevan|entrega|entregas|zona|zonas|pago|pagos|pagar|zelle|pago movil|efectivo|divisas|transferencia)\b/.test(
      normalized
    );

  if (asksOperational) {
    return {
      reply: `Por aquí puedo cotizarte precios y presentaciones del catálogo. Para confirmar detalles de horarios, entregas o formas de pago, consúltanos directo con un asesor por WhatsApp (${BUSINESS_CONFIG.displayPhone}):`,
      directAction: {
        label: "Consultar por WhatsApp",
        url: buildDirectWhatsAppUrl(`Hola ${BUSINESS_CONFIG.name}, quisiera consultar: ${rawQuery}`),
      },
    };
  }

  if (/\b(bcv|tasa|bolivares|bs|mayor|minimo|reglas|condiciones|como comprar|como pedir)\b/.test(normalized)) {
    return {
      reply: `*Modalidad de cotización:*\n${ASSISTANT_BUSINESS_RULES.wholesalePolicy}\n\n_${ASSISTANT_BUSINESS_RULES.exchangeNote}_`,
    };
  }

  return null;
}

function extractClauseIntent(clause: string): {
  quantity: number;
  mode: SaleMode;
  hasExplicitQuantity: boolean;
  hasExplicitOrderVerb: boolean;
  searchText: string;
} {
  const norm = normalizeAssistantText(clause);
  const hasExplicitOrderVerb = ORDER_ACTION_REGEX.test(norm);

  let mode: SaleMode = "caja";
  if (UNIT_MODE_REGEX.test(norm) && !BOX_MODE_REGEX.test(norm)) {
    mode = "unidad";
  }

  // Captura cantidades explícitas evitando confundir volúmenes (0.75, 355ml, 12 años).
  let quantity = 1;
  let hasExplicitQuantity = false;
  let searchText = norm;

  const numUnitPattern =
    /(?:^|\s)(\d{1,3})\s+(?:cajas?|cj|bultos?|unidad(?:es)?|und|botellas?|latas?|de)(?:\s+de)?(?=\s|$)/;
  const wordUnitPattern =
    /(?:^|\s)(un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce)\s+(?:cajas?|cj|bultos?|unidad(?:es)?|und|botellas?|latas?|de)(?:\s+de)?(?=\s|$)/;

  const numUnitMatch = norm.match(numUnitPattern);
  if (numUnitMatch) {
    quantity = Math.max(1, Math.min(999, parseInt(numUnitMatch[1], 10)));
    hasExplicitQuantity = true;
    searchText = norm.replace(numUnitPattern, " ").trim();
  } else {
    const wordMatch = norm.match(wordUnitPattern);
    if (wordMatch && SPANISH_NUMBERS[wordMatch[1]]) {
      quantity = SPANISH_NUMBERS[wordMatch[1]];
      hasExplicitQuantity = true;
      searchText = norm.replace(wordUnitPattern, " ").trim();
    }
  }

  return { quantity, mode, hasExplicitQuantity, hasExplicitOrderVerb, searchText };
}

function mergeIntoCart(
  cart: CartDraftItem[],
  item: AssistantItem,
  mode: SaleMode,
  quantity: number
): CartDraftItem[] {
  const effectiveMode: SaleMode = item.cantidadCaja <= 1 ? "unidad" : mode;
  const next = cart.map((entry) => ({ ...entry }));
  const existing = next.find(
    (entry) => entry.itemId === item.id && entry.mode === effectiveMode
  );

  if (existing) {
    existing.quantity += quantity;
  } else {
    next.push({ itemId: item.id, mode: effectiveMode, quantity });
  }
  return next;
}

export function processAssistantMessage(
  rawInput: string,
  currentCart: CartDraftItem[]
): EngineResult {
  const trimmed = rawInput.trim();
  const normalized = normalizeAssistantText(trimmed);
  const catalog = getAssistantCatalog();
  let workingCart = [...currentCart];

  // 1. Limpiar pedido actual
  if (/\b(vaciar|limpiar|borrar pedido|reiniciar|nuevo pedido|cancelar pedido)\b/.test(normalized)) {
    workingCart = [];
    return {
      updatedCart: workingCart,
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: "Listo, vacié tu cotización actual. ¿Qué producto te gustaría consultar o agregar ahora?",
        chips: getDefaultChips(false),
      },
    };
  }

  // 2. Ver resumen o cerrar cotización
  if (
    /\b(ver resumen|resumen|mi pedido|ver pedido|cuanto llevo|total|cerrar pedido|finalizar|enviar pedido|cotizacion)\b/.test(
      normalized
    ) &&
    !ORDER_ACTION_REGEX.test(normalized)
  ) {
    if (workingCart.length === 0) {
      return {
        updatedCart: workingCart,
        botMessage: {
          id: createId(),
          sender: "bot",
          timestamp: Date.now(),
          text: "Aún no tienes productos en tu cotización. Escribe el nombre de cualquier licor o bebida y añádelo con un toque.",
          chips: getDefaultChips(false),
        },
      };
    }

    const summary = buildQuoteSummary(workingCart);
    return {
      updatedCart: workingCart,
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: `Aquí tienes el resumen actualizado de tu cotización (${summary.totalItemsCount} ${
          summary.totalItemsCount === 1 ? "ítem" : "ítems"
        }). Toca el botón verde para enviarlo directo a nuestro WhatsApp:`,
        quoteSummary: summary,
        chips: getDefaultChips(true),
      },
    };
  }

  // 3. Ver categorías disponibles
  if (/\b(ver categorias|categorias|que venden|menu|catalogo)\b/.test(normalized)) {
    const categoryOptions: QuickChip[] = catalog.categories.map((cat) => ({
      label: cat,
      query: cat,
    }));

    return {
      updatedCart: workingCart,
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: `Tenemos *${catalog.categories.length} categorías* en nuestra lista vigente (${catalog.lista}). Toca la que quieras explorar o escribe el producto que buscas:`,
        inlineOptions: categoryOptions,
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  // 4. Consultas operativas sin datos locales (horarios, entregas, pagos) o modalidad BCV
  const operationalQuery = detectUnconfiguredOperationalQuery(trimmed, normalized);
  const potentialProductsDirect = searchCatalogItems(trimmed, 5);
  if (operationalQuery && potentialProductsDirect.length === 0) {
    return {
      updatedCart: workingCart,
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: operationalQuery.reply,
        directAction: operationalQuery.directAction,
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  // 5. Saludos o agradecimientos puros
  if (
    /^(hola|buenas|buenos dias|buenas tardes|buenas noches|que tal|saludos|hey|alo)+$/.test(
      normalized
    )
  ) {
    return {
      updatedCart: workingCart,
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: `¡Hola! Con gusto te atiendo en *${BUSINESS_CONFIG.name}*. Dime qué marca o presentación estás buscando y te doy el precio al instante.`,
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  if (/^(gracias|muchas gracias|perfecto|excelente|ok|vale|listo)+$/.test(normalized)) {
    const summary = workingCart.length > 0 ? buildQuoteSummary(workingCart) : undefined;
    return {
      updatedCart: workingCart,
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: summary
          ? "¡A la orden! Cuando quieras enviar tu cotización por WhatsApp solo presiona el botón de abajo, o dime si deseas agregar algo más."
          : "¡Siempre a la orden! Si necesitas consultar otro producto o armar un pedido, escríbeme por aquí.",
        quoteSummary: summary,
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  // 6. Búsqueda por categoría exacta (ej. "Rones", "Whisky", "Cervezas")
  const matchedCategory = findMatchingCategory(trimmed);
  if (matchedCategory && potentialProductsDirect.length <= 2) {
    const categoryItems = getItemsByCategory(matchedCategory, 8);
    const suggested: SuggestedProductAction[] = categoryItems.map((item) => ({
      item,
      defaultMode: item.cantidadCaja > 1 ? "caja" : "unidad",
      defaultQuantity: 1,
    }));

    return {
      updatedCart: workingCart,
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: `Estos son algunos productos disponibles en *${matchedCategory}*. Puedes ajustar caja/unidad y agregarlos directo a tu cotización:`,
        products: suggested,
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  // 7. Procesamiento multi-ítem o búsqueda de producto(s)
  const clauses = trimmed
    .split(/\s*(?:,|\n|\+|\sy\s)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const addedDescriptions: string[] = [];
  const suggestedMap = new Map<string, SuggestedProductAction>();
  const unresolvedClauses: string[] = [];

  for (const clause of clauses.length > 0 ? clauses : [trimmed]) {
    const { quantity, mode, hasExplicitQuantity, hasExplicitOrderVerb, searchText } =
      extractClauseIntent(clause);
    const matches = searchCatalogItems(searchText || clause, 6);

    if (matches.length === 0) {
      unresolvedClauses.push(clause);
      continue;
    }

    const topMatch = matches[0];
    const shouldAutoAdd =
      (hasExplicitOrderVerb || hasExplicitQuantity) &&
      matches.length === 1 &&
      topMatch.hasValidPrice;

    if (shouldAutoAdd) {
      workingCart = mergeIntoCart(workingCart, topMatch, mode, quantity);
      const effectiveMode = topMatch.cantidadCaja <= 1 ? "unidad" : mode;
      const unitPrice = effectiveMode === "caja" ? topMatch.precioCaja : topMatch.precioUnidad;
      const modeText =
        effectiveMode === "caja" ? `caja (x${topMatch.cantidadCaja})` : "unidad";
      addedDescriptions.push(
        `• ${quantity} x *${topMatch.descripcion}* (${modeText}) — ${formatUsd(unitPrice * quantity)}`
      );
    } else {
      for (const match of matches) {
        if (!suggestedMap.has(match.id)) {
          suggestedMap.set(match.id, {
            item: match,
            defaultMode: match.cantidadCaja <= 1 ? "unidad" : mode,
            defaultQuantity: quantity,
          });
        }
      }
    }
  }

  const suggestedProducts = Array.from(suggestedMap.values()).slice(0, 6);

  if (addedDescriptions.length > 0 || suggestedProducts.length > 0) {
    const segments: string[] = [];
    if (addedDescriptions.length > 0) {
      segments.push(`Agregué a tu cotización:\n${addedDescriptions.join("\n")}`);
    }
    if (suggestedProducts.length > 0) {
      segments.push(
        suggestedProducts.length === 1
          ? "Encontré esta presentación para ti. Elige caja o unidad y agrégala cuando gustes:"
          : "Encontré estas opciones disponibles. Elige la presentación exacta y agrégala con un toque:"
      );
    }
    if (unresolvedClauses.length > 0 && addedDescriptions.length > 0) {
      segments.push(
        `No encontré coincidencia exacta para: _${unresolvedClauses.join(", ")}_.`
      );
    }

    const summary =
      addedDescriptions.length > 0 && workingCart.length > 0
        ? buildQuoteSummary(workingCart)
        : undefined;

    return {
      updatedCart: workingCart,
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: segments.join("\n\n"),
        products: suggestedProducts.length > 0 ? suggestedProducts : undefined,
        quoteSummary: summary,
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  // 8. Fallback claro cuando no hubo coincidencia
  return {
    updatedCart: workingCart,
    botMessage: {
      id: createId(),
      sender: "bot",
      timestamp: Date.now(),
      text: `No encontré un producto exacto con *"${trimmed}"*.\n\nPrueba escribiendo solo la marca (ej. *Cacique*, *Polar*, *Santa Teresa*, *Buchanan's*, *Caroreña*) o explora las categorías:`,
      chips: [
        { label: "Ver categorías", query: "Ver categorías" },
        { label: "Rones", query: "Rones" },
        { label: "Whisky", query: "Whisky" },
        { label: "Cervezas", query: "Cervezas" },
      ],
    },
  };
}

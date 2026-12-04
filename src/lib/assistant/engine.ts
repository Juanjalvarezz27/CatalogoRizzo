// Motor conversacional local del asistente: intenciones, extracción de pedidos y respuestas fluidas.

import {
  ASSISTANT_BUSINESS_RULES,
  BUSINESS_CONFIG,
  buildTaggedWhatsAppUrl,
} from "@/config/business";
import { getAssistantCatalog, normalizeAssistantText } from "./catalogAdapter";
import {
  buildQuoteSummary,
  formatProductTitle,
  formatUsd,
  type CartDraftItem,
} from "./quoteEngine";
import {
  ENVASE_DISPLAY_LABELS,
  TYPE_DISPLAY_LABELS,
  extractMeaningfulTokens,
  findCategoryMention,
  findMatchingCategory,
  getBudgetItems,
  getEventRecommendationItems,
  getItemsByCategory,
  getPromoItems,
  hasStrongProductMatch,
  searchCatalogItems,
  strictSearchCatalog,
} from "./search";
import type {
  AssistantItem,
  ChatMessage,
  ConversationContext,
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

const PRICE_INQUIRY_REGEX =
  /\b(precio|precios|cuanto|cuesta|costaria|sale|salen|vale|valen|como|tienen|tienes|tiene|tendra|tendran|hay|disponible|disponibles|disponibilidad|manejan|venden|trabajan|cotiza(?:r|me)?)\b/i;

const ORDER_ACTION_REGEX =
  /\b(quiero|quisiera|ponme|agrega|agregar|anade|llevo|llevar|necesito|pedir|comprar|dame\s+(?:\d+|un|una|dos|tres|cuatro|cinco|seis|cajas?|botellas?|latas?))\b/i;

const BOX_MODE_REGEX = /\b(cajas?|cj|bultos?|paquetes?)\b/i;
const UNIT_MODE_REGEX = /\b(unidad(?:es)?|und|botellas?|latas?|litros?|sueltas?)\b/i;

export interface EngineResult {
  botMessage: ChatMessage;
  updatedCart: CartDraftItem[];
  updatedContext: ConversationContext;
}

function createId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function getDefaultChips(hasItems: boolean): QuickChip[] {
  if (hasItems) {
    return [
      { label: "Ver resumen y enviar", query: "Ver resumen de mi pedido" },
      { label: "Ver categorías", query: "Ver categorías" },
      { label: "Promociones", query: "Promociones" },
      { label: "Rones", query: "Rones" },
      { label: "Horarios y pagos", query: "Horarios y pagos" },
    ];
  }

  return [
    { label: "Ver categorías", query: "Ver categorías" },
    { label: "Promociones", query: "Promociones" },
    { label: "Rones", query: "Rones" },
    { label: "Whisky", query: "Whisky" },
    { label: "Horarios y pagos", query: "Horarios y pagos" },
  ];
}

export function createWelcomeMessage(hasItems = false): ChatMessage {
  const { lista } = getAssistantCatalog();
  return {
    id: createId(),
    sender: "bot",
    timestamp: Date.now(),
    text: `¡Hola! Bienvenido a *${BUSINESS_CONFIG.name}* (${BUSINESS_CONFIG.city}).\n\nConsúltame al instante *disponibilidad y precios al mayor* (${lista}) por caja o unidad. Si deseas, también puedes armar tu pedido y enviarlo listo por WhatsApp.\n\nPrueba preguntando: *"¿Tienen Cacique?"*, *"¿A cómo la caja de Polar?"* o *"Horarios y pagos"*.`,
    chips: getDefaultChips(hasItems),
  };
}

export function getLiveTrujilloStatus(): { timeLabel: string; isOpen: boolean } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Caracas",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "12");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const totalMinutes = (hour === 24 ? 0 : hour) * 60 + minute;
  const isOpen = totalMinutes >= 9 * 60 && totalMinutes < 18 * 60 + 30;

  const timeLabel = new Intl.DateTimeFormat("es-VE", {
    timeZone: "America/Caracas",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(now);

  return { timeLabel, isOpen };
}

function detectOperationalQuery(
  rawQuery: string,
  normalized: string
): { reply: string; directAction?: { label: string; url: string } } | null {
  const asksCurrentTime =
    /\b(que hora es|dime la hora|que hora son|la hora|tienes hora|hora actual)\b/.test(normalized) &&
    !/\b(abren|cierran|trabajan|atienden|horario)\b/.test(normalized);

  const asksStoreSummary =
    /\b(horarios? y pagos?|info tienda|informacion de la tienda|como comprar|como pedir|reglas|condiciones)\b/.test(
      normalized
    );

  const asksLocationOrHours =
    /\b(horario|horarios|hora|horas|abren|abre|abierto|abierta|abiertos|cierran|cierra|cerrado|trabajan|trabaja|atienden|atiende|laboran|direccion|ubicacion|ubicados|donde|donde estan|donde quedan|llegar|trujillo|instagram|redes)\b/.test(
      normalized
    );

  const asksPayments =
    /\b(pago|pagos|pagar|cashea|zelle|pago movil|pagomovil|efectivo|divisas|transferencia|punto|bcv|tasa|bolivares|bs|mayor|minimo)\b/.test(
      normalized
    );

  const asksDelivery =
    /\b(delivery|envio|envios|despacho|domicilio|llevan|llegan|entrega|entregas|retiro|tienda|zona|zonas|valera|carvajal|bocono|pampan|pampanito|motatan|escucque|betijoque)\b/.test(
      normalized
    );

  const asksHuman =
    /\b(asesor|humano|persona|vendedor|hablar con|telefono|numero|whatsapp|contacto)\b/.test(
      normalized
    );

  if (asksCurrentTime) {
    const { timeLabel, isOpen } = getLiveTrujilloStatus();
    return {
      reply: `En Trujillo son las *${timeLabel}* — en este momento *${
        isOpen ? "estamos abiertos" : "estamos cerrados"
      }* (atendemos de *${BUSINESS_CONFIG.hours}*).\n\n• *Dirección:* ${BUSINESS_CONFIG.address}\n• *Despacho:* ${BUSINESS_CONFIG.deliverySummary}`,
    };
  }

  if (asksHuman) {
    return {
      reply: `Si necesitas atención directa con un asesor de *${BUSINESS_CONFIG.name}*, puedes escribirnos al WhatsApp *${BUSINESS_CONFIG.displayPhone}* (atendemos de *${BUSINESS_CONFIG.hours}*):`,
      directAction: {
        label: "Escribir por WhatsApp",
        url: buildTaggedWhatsAppUrl(
          "ATENCION",
          `Hola, vengo del Catálogo Web y necesito consultar:\n"${rawQuery}"`
        ),
      },
    };
  }

  if (asksStoreSummary || (asksLocationOrHours && asksPayments)) {
    const { timeLabel, isOpen } = getLiveTrujilloStatus();
    return {
      reply: [
        `*Información de ${BUSINESS_CONFIG.name} (${BUSINESS_CONFIG.city}):*`,
        `• *Estado ahora (${timeLabel}):* ${isOpen ? "Abiertos" : "Cerrados"}`,
        `• *Horario:* ${BUSINESS_CONFIG.hours}`,
        `• *Dirección:* ${BUSINESS_CONFIG.address}`,
        `• *Despacho:* ${BUSINESS_CONFIG.deliverySummary}`,
        `• *Métodos de pago:* ${BUSINESS_CONFIG.paymentMethods.join(", ")}`,
        `• *Instagram:* ${BUSINESS_CONFIG.instagram}`,
        "",
        `_${ASSISTANT_BUSINESS_RULES.exchangeNote}_`,
      ].join("\n"),
    };
  }

  if (asksDelivery) {
    return {
      reply: [
        `*Entregas y retiro en ${BUSINESS_CONFIG.name}:*`,
        `• ${BUSINESS_CONFIG.deliverySummary}`,
        `• *Dirección:* ${BUSINESS_CONFIG.address}`,
        `• *Horario de atención:* ${BUSINESS_CONFIG.hours}`,
      ].join("\n"),
      directAction: {
        label: "Coordinar delivery por WhatsApp",
        url: buildTaggedWhatsAppUrl(
          "ATENCION",
          `Hola, quiero coordinar despacho/delivery en Trujillo:\n"${rawQuery}"`
        ),
      },
    };
  }

  if (asksLocationOrHours) {
    const { timeLabel, isOpen } = getLiveTrujilloStatus();
    return {
      reply: [
        `*Ubicación y horario de ${BUSINESS_CONFIG.name}:*`,
        `• *Estado ahora (${timeLabel}):* ${isOpen ? "Abiertos" : "Cerrados"}`,
        `• *Horario:* ${BUSINESS_CONFIG.hours}`,
        `• *Dirección:* ${BUSINESS_CONFIG.address}`,
        `• *Despacho:* ${BUSINESS_CONFIG.deliverySummary}`,
        `• *Instagram:* ${BUSINESS_CONFIG.instagram}`,
      ].join("\n"),
    };
  }

  if (asksPayments) {
    const mentionsZelle = /\bzelle\b/.test(normalized);
    return {
      reply: [
        mentionsZelle
          ? "Por ahora no manejamos Zelle. *Nuestros métodos de pago aceptados son:*"
          : "*Métodos de pago aceptados:*",
        `${BUSINESS_CONFIG.paymentMethods.join(" · ")}`,
        "",
        `*Modalidad:* ${ASSISTANT_BUSINESS_RULES.wholesalePolicy}`,
        `_${ASSISTANT_BUSINESS_RULES.exchangeNote}_`,
      ].join("\n"),
    };
  }

  return null;
}

function extractClauseIntent(clause: string): {
  quantity: number;
  mode: SaleMode;
  hasExplicitQuantity: boolean;
  hasExplicitOrderVerb: boolean;
  hasPriceInquiry: boolean;
  searchText: string;
} {
  const norm = normalizeAssistantText(clause);
  const hasPriceInquiry = PRICE_INQUIRY_REGEX.test(norm);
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

  return {
    quantity,
    mode,
    hasExplicitQuantity,
    hasExplicitOrderVerb,
    hasPriceInquiry,
    searchText,
  };
}

export function formatRepresentativeSummaryLines(items: AssistantItem[]): string {
  return items
    .map((item) => {
      const title = formatProductTitle(item.descripcion);
      if (!item.hasValidPrice) return `• *${title}* — Precio sujeto a consulta`;
      if (item.cantidadCaja > 1) {
        return `• *${title}* — Unid: ${formatUsd(item.precioUnidad)} | Caja (x${item.cantidadCaja}): ${formatUsd(
          item.precioCaja
        )}`;
      }
      return `• *${title}* — ${formatUsd(item.precioUnidad)}`;
    })
    .join("\n");
}

function getCategorySecondaryNote(category: string): string | undefined {
  if (category === "RONES") {
    return "También contamos con opciones más económicas en *Licores de Ron* (desde $1.85 la unidad) por si te interesan.";
  }
  if (category === "WHISKY") {
    return "También tenemos opciones más económicas en *Licores de Whisky* (desde $3.99 la unidad) por si te interesan.";
  }
  if (category === "TEQUILAS") {
    return "También contamos con opciones económicas en *Licores de Agave* (desde $5.68 la unidad).";
  }
  return undefined;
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

function detectOrdinalIndex(norm: string, total: number): number | null {
  if (total <= 0) return null;
  if (/\b(primero|primera|1ro|1ra)\b/.test(norm) || /\bdel\s+1\b|\bel\s+1\b(?!l)/.test(norm)) {
    return 0;
  }
  if (total >= 2 && (/\b(segundo|segunda|2do|2da)\b/.test(norm) || /\bdel\s+2\b|\bel\s+2\b/.test(norm))) {
    return 1;
  }
  if (total >= 3 && (/\b(tercero|tercera|3ro|3ra)\b/.test(norm) || /\bdel\s+3\b|\bel\s+3\b/.test(norm))) {
    return 2;
  }
  if (total >= 4 && (/\b(cuarto|cuarta|4to|4ta)\b/.test(norm) || /\bdel\s+4\b|\bel\s+4\b/.test(norm))) {
    return 3;
  }
  if (/\b(ultimo|ultima)\b/.test(norm)) {
    return total - 1;
  }
  if (total === 1 && /\b(ese|esa|eso|este|esta|ese mismo)\b/.test(norm)) {
    return 0;
  }
  return null;
}

function matchItemInPreviousList(
  previousItems: AssistantItem[],
  queryTokens: string[]
): AssistantItem[] {
  if (queryTokens.length === 0) return [];
  return previousItems.filter((item) =>
    queryTokens.every((qt) =>
      item.tokens.some((it) => it === qt || it.startsWith(qt) || qt.startsWith(it))
    )
  );
}

function parseBudgetQuery(norm: string): {
  maxPrice?: number;
  sort?: "asc" | "desc";
  mode: SaleMode;
} | null {
  const maxMatch =
    norm.match(/(?:menos de|por debajo de|debajo de|bajo de|hasta|maximo|con)\s*\$?\s*(\d+(?:\.\d+)?)/) ??
    norm.match(/\$\s*(\d+(?:\.\d+)?)/);

  const asksCheap = /\b(economico|economicos|economica|economicas|barato|baratos|barata|baratas|accesible|accesibles)\b/.test(
    norm
  );
  const asksPremium = /\b(premium|caro|caros|lujo|fino|finos|mejor|mejores|top)\b/.test(norm);

  if (!maxMatch && !asksCheap && !asksPremium) return null;

  const explicitBox = BOX_MODE_REGEX.test(norm);
  const explicitUnit = UNIT_MODE_REGEX.test(norm);
  const maxPrice = maxMatch ? parseFloat(maxMatch[1]) : undefined;
  const mode: SaleMode = explicitBox && !explicitUnit ? "caja" : "unidad";

  return {
    maxPrice,
    sort: asksPremium ? "desc" : "asc",
    mode,
  };
}

export function processAssistantMessage(
  rawInput: string,
  currentCart: CartDraftItem[],
  context: ConversationContext = { lastProducts: [] }
): EngineResult {
  const trimmed = rawInput.trim();
  const normalized = normalizeAssistantText(trimmed);
  const catalog = getAssistantCatalog();
  let workingCart = [...currentCart];
  const emptyContext: ConversationContext = { lastProducts: [] };

  // 1. Limpiar pedido actual
  if (/\b(vaciar|limpiar|borrar pedido|reiniciar|nuevo pedido|cancelar pedido)\b/.test(normalized)) {
    workingCart = [];
    return {
      updatedCart: workingCart,
      updatedContext: emptyContext,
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
        updatedContext: context,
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
      updatedContext: context,
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: `Aquí tienes el resumen actualizado de tu cotización (${summary.totalItemsCount} ${
          summary.totalItemsCount === 1 ? "ítem" : "ítems"
        }). Elige entrega y pago abajo antes de enviar:`,
        quoteSummary: summary,
        chips: getDefaultChips(true),
      },
    };
  }

  // 3. Ver categorías disponibles (o consultas sueltas tipo "precio", "precios", "lista")
  if (
    /\b(ver categorias|categorias|que venden|menu|catalogo)\b/.test(normalized) ||
    /^(precio|precios|lista|tarifas?)$/.test(normalized)
  ) {
    const categoryOptions: QuickChip[] = catalog.categories.map((cat) => ({
      label: cat,
      query: cat,
    }));

    return {
      updatedCart: workingCart,
      updatedContext: context,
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

  // 3.5 Paginación ("Ver más" sobre la última categoría explorada)
  if (
    context.lastCategory &&
    /^(ver mas|ver mas opciones|mas opciones|mas|siguiente|siguientes|otros|otras)$/.test(normalized)
  ) {
    const nextOffset = (context.lastCategoryOffset ?? 0) + 6;
    const page = getItemsByCategory(context.lastCategory, 6, nextOffset);

    if (page.items.length === 0) {
      return {
        updatedCart: workingCart,
        updatedContext: context,
        botMessage: {
          id: createId(),
          sender: "bot",
          timestamp: Date.now(),
          text: `Ya viste todos los productos disponibles de *${context.lastCategory}*. ¿Deseas explorar otra categoría o buscar una marca específica?`,
          inlineOptions: [{ label: "Ver todas las categorías", query: "Ver categorías" }],
          chips: getDefaultChips(workingCart.length > 0),
        },
      };
    }

    const suggested: SuggestedProductAction[] = page.items.map((item) => ({
      item,
      defaultMode: item.cantidadCaja > 1 ? "caja" : "unidad",
      defaultQuantity: 1,
    }));

    return {
      updatedCart: workingCart,
      updatedContext: {
        lastProducts: page.items,
        lastCategory: context.lastCategory,
        lastCategoryOffset: nextOffset,
      },
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: `Más opciones en *${context.lastCategory}* (${nextOffset + 1}–${nextOffset + page.items.length} de ${page.total}):`,
        products: suggested,
        inlineOptions: page.hasMore ? [{ label: "Ver más opciones", query: "Ver más" }] : undefined,
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  // 4. Consultas operativas (horarios, hora actual, dirección, entregas, métodos de pago, tasa BCV)
  const operationalQuery = detectOperationalQuery(trimmed, normalized);
  const potentialProductsDirect = searchCatalogItems(trimmed, 5);
  if (operationalQuery && !hasStrongProductMatch(trimmed)) {
    return {
      updatedCart: workingCart,
      updatedContext: context,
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

  // 4.2 Identidad, ayuda o cómo funciona el asistente
  if (
    /\b(quien eres|como te llamas|eres un bot|eres una ia|que puedes hacer|que haces|para que sirves|ayuda|como funciona|no entiendo)\b/.test(
      normalized
    ) &&
    !hasStrongProductMatch(trimmed)
  ) {
    return {
      updatedCart: workingCart,
      updatedContext: context,
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: `Soy el asistente virtual de *${BUSINESS_CONFIG.name}* (${BUSINESS_CONFIG.city}). Puedo ayudarte al instante con:\n• *Precios y disponibilidad* por caja o unidad (ej: *"¿a cómo la caja de Zulia?"*)\n• *Promociones, presupuestos o recomendaciones* para reuniones\n• *Horarios, dirección, delivery y métodos de pago* (incluido Cashea)\n• *Armar tu cotización* para enviarla lista por WhatsApp`,
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  // 4.5 Promociones y combos del catálogo (solo si no nombró un producto específico con "promo" en su descripción)
  const promoStrippedTokens = extractMeaningfulTokens(
    normalized.replace(/\b(promo|promocion|promociones|oferta|ofertas|descuento|descuentos|obsequio)\b/g, " ")
  );
  if (
    /\b(promo|promocion|promociones|oferta|ofertas|descuento|descuentos|obsequio)\b/.test(normalized) &&
    promoStrippedTokens.length === 0
  ) {
    const promos = getPromoItems(6);
    if (promos.length > 0) {
      return {
        updatedCart: workingCart,
        updatedContext: { lastProducts: promos },
        botMessage: {
          id: createId(),
          sender: "bot",
          timestamp: Date.now(),
          text: `Estas son las *promociones vigentes* en nuestro catálogo (${catalog.lista}):`,
          products: promos.map((item) => ({
            item,
            defaultMode: item.cantidadCaja > 1 ? "caja" : "unidad",
            defaultQuantity: 1,
          })),
          chips: getDefaultChips(workingCart.length > 0),
        },
      };
    }
  }

  // 4.6 Recomendaciones para fiesta, reunión o regalo
  if (
    /\b(fiesta|reunion|cumpleanos|evento|boda|regalo|regalar|recomienda|recomiendame|recomiendas)\b/.test(
      normalized
    )
  ) {
    const mentionedCat = findCategoryMention(trimmed);
    if (mentionedCat) {
      const catRecs = getItemsByCategory(mentionedCat, 6, 0).items.filter((i) => i.hasValidPrice);
      if (catRecs.length > 0) {
        return {
          updatedCart: workingCart,
          updatedContext: { lastProducts: catRecs, lastCategory: mentionedCat, lastCategoryOffset: 0 },
          botMessage: {
            id: createId(),
            sender: "bot",
            timestamp: Date.now(),
            text: `Te recomiendo estas opciones populares en *${mentionedCat}*:`,
            products: catRecs.map((item) => ({
              item,
              defaultMode: item.cantidadCaja > 1 ? "caja" : "unidad",
              defaultQuantity: 1,
            })),
            chips: getDefaultChips(workingCart.length > 0),
          },
        };
      }
    }

    const kind = /\b(regalo|regalar|especial|premium)\b/.test(normalized) ? "regalo" : "fiesta";
    const recs = getEventRecommendationItems(kind, 6);
    return {
      updatedCart: workingCart,
      updatedContext: { lastProducts: recs },
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text:
          kind === "regalo"
            ? "Para un *regalo especial*, estas opciones premium tienen excelente salida:"
            : "Para una *reunión o fiesta*, estas son las opciones más pedidas al mayor en Licorería Rizzo:",
        products: recs.map((item) => ({
          item,
          defaultMode: item.cantidadCaja > 1 ? "caja" : "unidad",
          defaultQuantity: 1,
        })),
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  // 4.7 Búsqueda por presupuesto ("menos de $20", "ron económico", "whisky premium")
  const budgetIntent = parseBudgetQuery(normalized);
  if (budgetIntent && (budgetIntent.maxPrice !== undefined || !hasStrongProductMatch(trimmed))) {
    const mentionedCat = findCategoryMention(trimmed);
    const budgetMatches = getBudgetItems({
      maxPrice: budgetIntent.maxPrice,
      mode: budgetIntent.mode,
      category: mentionedCat,
      sort: budgetIntent.sort,
      limit: 6,
    });

    if (budgetMatches.length > 0) {
      const scopeLabel = mentionedCat ? ` en *${mentionedCat}*` : "";
      const modeLabel = budgetIntent.mode === "caja" ? "por caja" : "por unidad";
      const headline =
        budgetIntent.maxPrice !== undefined
          ? `Opciones disponibles${scopeLabel} hasta *${formatUsd(budgetIntent.maxPrice)}* (${modeLabel}):`
          : budgetIntent.sort === "desc"
          ? `Opciones *premium* disponibles${scopeLabel}:`
          : `Opciones más *económicas* disponibles${scopeLabel}:`;

      return {
        updatedCart: workingCart,
        updatedContext: { lastProducts: budgetMatches, lastMode: budgetIntent.mode },
        botMessage: {
          id: createId(),
          sender: "bot",
          timestamp: Date.now(),
          text: headline,
          products: budgetMatches.map((item) => ({
            item,
            defaultMode: item.cantidadCaja <= 1 ? "unidad" : budgetIntent.mode,
            defaultQuantity: 1,
          })),
          chips: getDefaultChips(workingCart.length > 0),
        },
      };
    }
  }

  // 5. Saludos o agradecimientos puros
  if (
    /^(hola|buenas|buen dia|buenos dias|buenas tardes|buenas noches|que tal|saludos|hey|alo)+$/.test(
      normalized
    )
  ) {
    return {
      updatedCart: workingCart,
      updatedContext: context,
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: `¡Hola! Con gusto te atiendo en *${BUSINESS_CONFIG.name}*. Escríbeme la marca o producto que buscas y te muestro disponibilidad y precio al instante.`,
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  if (/^(gracias|muchas gracias|perfecto|excelente|ok|vale|listo)+$/.test(normalized)) {
    const summary = workingCart.length > 0 ? buildQuoteSummary(workingCart) : undefined;
    return {
      updatedCart: workingCart,
      updatedContext: context,
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: summary
          ? "¡A la orden! Cuando quieras enviar tu pedido por WhatsApp solo toca el botón de abajo, o dime si deseas consultar otro precio."
          : "¡Siempre a la orden! Si necesitas consultar otro precio o armar un pedido, escríbeme por aquí.",
        quoteSummary: summary,
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  // 5.5 Memoria de conversación sobre los últimos productos mostrados
  if (context.lastProducts.length > 0) {
    const clauseData = extractClauseIntent(trimmed);
    const ordinalIdx = detectOrdinalIndex(normalized, context.lastProducts.length);

    if (ordinalIdx !== null) {
      const target = context.lastProducts[ordinalIdx];
      const wantsOrder =
        clauseData.hasExplicitOrderVerb ||
        (clauseData.hasExplicitQuantity && !clauseData.hasPriceInquiry);

      if (wantsOrder && target.hasValidPrice) {
        workingCart = mergeIntoCart(workingCart, target, clauseData.mode, clauseData.quantity);
        const effectiveMode = target.cantidadCaja <= 1 ? "unidad" : clauseData.mode;
        const unitPrice = effectiveMode === "caja" ? target.precioCaja : target.precioUnidad;
        const summary = buildQuoteSummary(workingCart);

        return {
          updatedCart: workingCart,
          updatedContext: { ...context, lastProducts: [target], lastMode: effectiveMode },
          botMessage: {
            id: createId(),
            sender: "bot",
            timestamp: Date.now(),
            text: `Agregué *${clauseData.quantity} x ${formatProductTitle(target.descripcion)}* (${
              effectiveMode === "caja" ? `caja x${target.cantidadCaja}` : "unidad"
            }) — ${formatUsd(unitPrice * clauseData.quantity)}.`,
            quoteSummary: summary,
            chips: getDefaultChips(true),
          },
        };
      }

      return {
        updatedCart: workingCart,
        updatedContext: { ...context, lastProducts: [target], lastMode: clauseData.mode },
        botMessage: {
          id: createId(),
          sender: "bot",
          timestamp: Date.now(),
          text: target.hasValidPrice
            ? `*${formatProductTitle(target.descripcion)}*:\n• *Caja (x${target.cantidadCaja}):* ${formatUsd(
                target.precioCaja
              )}\n• *Unidad:* ${formatUsd(target.precioUnidad)}`
            : `Tenemos *${formatProductTitle(target.descripcion)}* sujeto a consulta directa:`,
          products: [
            {
              item: target,
              defaultMode: target.cantidadCaja <= 1 ? "unidad" : clauseData.mode,
              defaultQuantity: clauseData.quantity,
            },
          ],
          chips: getDefaultChips(workingCart.length > 0),
        },
      };
    }

    // Cambio de modalidad o pedido directo sobre el último producto único mostrado (ej. "dame 2 cajas" vs "¿y por unidad?")
    const remainingTokens = extractMeaningfulTokens(clauseData.searchText);
    const asksModeSwitch =
      remainingTokens.length === 0 && (BOX_MODE_REGEX.test(normalized) || UNIT_MODE_REGEX.test(normalized));

    if (
      asksModeSwitch &&
      context.lastProducts.length === 1 &&
      (clauseData.hasExplicitOrderVerb || (clauseData.hasExplicitQuantity && !clauseData.hasPriceInquiry)) &&
      context.lastProducts[0].hasValidPrice
    ) {
      const target = context.lastProducts[0];
      workingCart = mergeIntoCart(workingCart, target, clauseData.mode, clauseData.quantity);
      const effectiveMode = target.cantidadCaja <= 1 ? "unidad" : clauseData.mode;
      const unitPrice = effectiveMode === "caja" ? target.precioCaja : target.precioUnidad;
      const summary = buildQuoteSummary(workingCart);

      return {
        updatedCart: workingCart,
        updatedContext: { ...context, lastProducts: [target], lastMode: effectiveMode },
        botMessage: {
          id: createId(),
          sender: "bot",
          timestamp: Date.now(),
          text: `Agregué *${clauseData.quantity} x ${formatProductTitle(target.descripcion)}* (${
            effectiveMode === "caja" ? `caja x${target.cantidadCaja}` : "unidad"
          }) — ${formatUsd(unitPrice * clauseData.quantity)}.`,
          quoteSummary: summary,
          chips: getDefaultChips(true),
        },
      };
    }

    if (asksModeSwitch) {
      const switchedMode: SaleMode = UNIT_MODE_REGEX.test(normalized) ? "unidad" : "caja";
      const summaryLines = context.lastProducts
        .slice(0, 4)
        .filter((i) => i.hasValidPrice)
        .map((i) => {
          const p = switchedMode === "caja" ? i.precioCaja : i.precioUnidad;
          return `• *${formatProductTitle(i.descripcion)}:* ${formatUsd(p)}`;
        });

      return {
        updatedCart: workingCart,
        updatedContext: { ...context, lastMode: switchedMode },
        botMessage: {
          id: createId(),
          sender: "bot",
          timestamp: Date.now(),
          text: `Precios *${switchedMode === "caja" ? "por caja" : "por unidad"}* de los productos anteriores:\n${summaryLines.join(
            "\n"
          )}`,
          products: context.lastProducts.map((item) => ({
            item,
            defaultMode: item.cantidadCaja <= 1 ? "unidad" : switchedMode,
            defaultQuantity: clauseData.quantity,
          })),
          chips: getDefaultChips(workingCart.length > 0),
        },
      };
    }

    // Referencia a presentación/detalle dentro de los últimos productos (ej: "1L", "0.75", "el de litro")
    const isPresentationToken = (t: string) =>
      /^(?:\d+(?:\.\d+)?l?|litro|litros|media|grande|lata|latas|botella|retornable|ret|blanco|dorado|anejo|reposado|especial|promo|azul|natural|12|18|40|80|250ml|355ml|295ml|207ml)$/.test(
        t
      );
    const onlyPresentationFollowup =
      remainingTokens.length > 0 && remainingTokens.every(isPresentationToken);

    if (remainingTokens.length > 0 && (onlyPresentationFollowup || potentialProductsDirect.length === 0)) {
      const contextMatches = matchItemInPreviousList(context.lastProducts, remainingTokens);
      if (contextMatches.length > 0) {
        const chosen = contextMatches[0];
        if (
          contextMatches.length === 1 &&
          (clauseData.hasExplicitOrderVerb || (clauseData.hasExplicitQuantity && !clauseData.hasPriceInquiry)) &&
          chosen.hasValidPrice
        ) {
          workingCart = mergeIntoCart(workingCart, chosen, clauseData.mode, clauseData.quantity);
          const effectiveMode = chosen.cantidadCaja <= 1 ? "unidad" : clauseData.mode;
          const unitPrice = effectiveMode === "caja" ? chosen.precioCaja : chosen.precioUnidad;
          const summary = buildQuoteSummary(workingCart);
          return {
            updatedCart: workingCart,
            updatedContext: { ...context, lastProducts: [chosen], lastMode: effectiveMode },
            botMessage: {
              id: createId(),
              sender: "bot",
              timestamp: Date.now(),
              text: `Agregué *${clauseData.quantity} x ${formatProductTitle(chosen.descripcion)}* (${
                effectiveMode === "caja" ? `caja x${chosen.cantidadCaja}` : "unidad"
              }) — ${formatUsd(unitPrice * clauseData.quantity)}.`,
              quoteSummary: summary,
              chips: getDefaultChips(true),
            },
          };
        }

        return {
          updatedCart: workingCart,
          updatedContext: { ...context, lastProducts: contextMatches },
          botMessage: {
            id: createId(),
            sender: "bot",
            timestamp: Date.now(),
            text:
              contextMatches.length === 1 && chosen.hasValidPrice
                ? `*${formatProductTitle(chosen.descripcion)}*:\n• *Caja (x${chosen.cantidadCaja}):* ${formatUsd(
                    chosen.precioCaja
                  )} (${formatUsd(chosen.precioUnidad)} c/u)`
                : "Aquí tienes la presentación que mencionas:",
            products: contextMatches.map((item) => ({
              item,
              defaultMode: item.cantidadCaja <= 1 ? "unidad" : clauseData.mode,
              defaultQuantity: clauseData.quantity,
            })),
            chips: getDefaultChips(workingCart.length > 0),
          },
        };
      }
    }
  }

  // 6. Búsqueda por categoría exacta o alias (ej. "Rones", "Whisky", "Cervezas")
  const matchedCategory = findMatchingCategory(trimmed);
  if (matchedCategory) {
    const page = getItemsByCategory(matchedCategory, 6, 0);
    const suggested: SuggestedProductAction[] = page.items.map((item) => ({
      item,
      defaultMode: item.cantidadCaja > 1 ? "caja" : "unidad",
      defaultQuantity: 1,
    }));

    const isWide = page.total > page.items.length;
    const secondary = getCategorySecondaryNote(matchedCategory);
    const textParts: string[] = [
      isWide
        ? `En *${matchedCategory}* tenemos ${page.total} opciones (${catalog.lista}). Te muestro ${page.items.length} representativas de menor a mayor precio:\n\n${formatRepresentativeSummaryLines(
            page.items
          )}`
        : `Opciones disponibles en *${matchedCategory}* (${catalog.lista}):\n\n${formatRepresentativeSummaryLines(
            page.items
          )}`,
    ];
    if (secondary) textParts.push(secondary);
    if (isWide) textParts.push("¿Buscas alguna marca o presupuesto en particular?");

    return {
      updatedCart: workingCart,
      updatedContext: {
        lastProducts: page.items,
        lastCategory: matchedCategory,
        lastCategoryOffset: 0,
      },
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: textParts.join("\n\n"),
        products: suggested,
        inlineOptions: page.hasMore ? [{ label: "Ver más opciones", query: "Ver más" }] : undefined,
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  // 7. Procesamiento multi-ítem o consulta estricta por atributos (tipo, envase, marca, tamaño)
  const normalizedDecimalsInput = trimmed.replace(/(\d),(\d)/g, "$1.$2");
  const isSinglePhraseWithY = /\b(blanco y negro|menta y eucalipto|tinta y blanca|cafe y harina)\b/.test(
    normalized
  );

  const rawClauses = isSinglePhraseWithY
    ? [normalizedDecimalsInput]
    : normalizedDecimalsInput
        .split(/\s*(?:,|\n|\+|\sy\s)\s*/i)
        .map((c) => c.trim())
        .filter(Boolean);

  const clauses = rawClauses.filter((c) => {
    const intent = extractClauseIntent(c);
    return extractMeaningfulTokens(intent.searchText || c).length > 0;
  });

  // Si es una sola consulta (sin múltiples productos), manejamos respuestas ricas de atributos (envase faltante, marca faltante, nota económica).
  if (clauses.length <= 1) {
    const singleClause = clauses[0] ?? trimmed;
    const intent = extractClauseIntent(singleClause);
    const cleanQuery = intent.searchText || singleClause;

    if (extractMeaningfulTokens(cleanQuery).length > 0) {
      const strictRes = strictSearchCatalog(cleanQuery, 6);

      // Caso A: Combinación tipo + envase inexistente (ej. "whisky en lata" o "cacique en lata")
      if (strictRes.missingEnvaseCombination) {
        const { subjectLabel, requestedEnvase, availableEnvases, alternatives } =
          strictRes.missingEnvaseCombination;
        const reqEnvLabel = ENVASE_DISPLAY_LABELS[requestedEnvase];
        const availLabels = availableEnvases.map((e) => `*${ENVASE_DISPLAY_LABELS[e]}*`).join(" o ");

        return {
          updatedCart: workingCart,
          updatedContext: { lastProducts: alternatives },
          botMessage: {
            id: createId(),
            sender: "bot",
            timestamp: Date.now(),
            text: `*${subjectLabel}* no viene en *${reqEnvLabel}* en nuestro catálogo; actualmente está disponible en ${availLabels}:\n\n${formatRepresentativeSummaryLines(
              alternatives
            )}`,
            products: alternatives.map((item) => ({
              item,
              defaultMode: item.cantidadCaja <= 1 ? "unidad" : intent.mode,
              defaultQuantity: intent.quantity,
            })),
            chips: getDefaultChips(workingCart.length > 0),
          },
        };
      }

      // Caso B: Pidió marca inexistente dentro de una categoría real (ej. "cerveza regional", "ron diplomatico")
      if (strictRes.missingBrandInTipo) {
        const tipoLabel = TYPE_DISPLAY_LABELS[strictRes.missingBrandInTipo];
        const alts = strictRes.items;
        const parts: string[] = [
          `No tenemos esa marca exacta en lista ahora mismo, pero estas son las opciones disponibles en *${tipoLabel}* (${catalog.lista}):\n\n${formatRepresentativeSummaryLines(
            alts
          )}`,
        ];
        if (strictRes.totalMatches > alts.length) {
          parts.push("¿Buscas alguna otra marca o presupuesto en particular?");
        }
        return {
          updatedCart: workingCart,
          updatedContext: { lastProducts: alts },
          botMessage: {
            id: createId(),
            sender: "bot",
            timestamp: Date.now(),
            text: parts.join("\n\n"),
            products: alts.map((item) => ({
              item,
              defaultMode: item.cantidadCaja <= 1 ? "unidad" : intent.mode,
              defaultQuantity: intent.quantity,
            })),
            chips: getDefaultChips(workingCart.length > 0),
          },
        };
      }

      // Caso C: Coincidencias válidas estrictas
      if (strictRes.items.length > 0) {
        const matches = strictRes.items;
        const topMatch = matches[0];
        const shouldAutoAdd =
          (intent.hasExplicitOrderVerb || (intent.hasExplicitQuantity && !intent.hasPriceInquiry)) &&
          matches.length === 1 &&
          topMatch.hasValidPrice;

        if (shouldAutoAdd) {
          workingCart = mergeIntoCart(workingCart, topMatch, intent.mode, intent.quantity);
          const effectiveMode = topMatch.cantidadCaja <= 1 ? "unidad" : intent.mode;
          const unitPrice = effectiveMode === "caja" ? topMatch.precioCaja : topMatch.precioUnidad;
          const modeText =
            effectiveMode === "caja" ? `caja (x${topMatch.cantidadCaja})` : "unidad";
          const summary = buildQuoteSummary(workingCart);

          const textBlocks: string[] = [];
          if (operationalQuery) textBlocks.push(operationalQuery.reply);
          textBlocks.push(
            `Agregué a tu cotización:\n• ${intent.quantity} x *${formatProductTitle(
              topMatch.descripcion
            )}* (${modeText}) — ${formatUsd(unitPrice * intent.quantity)}`
          );

          return {
            updatedCart: workingCart,
            updatedContext: { lastProducts: [topMatch], lastMode: effectiveMode },
            botMessage: {
              id: createId(),
              sender: "bot",
              timestamp: Date.now(),
              text: textBlocks.join("\n\n"),
              quoteSummary: summary,
              chips: getDefaultChips(true),
            },
          };
        }

        const segments: string[] = [];
        if (operationalQuery) segments.push(operationalQuery.reply);
        if (strictRes.compoundClarification) segments.push(strictRes.compoundClarification);

        if (matches.length === 1) {
          const only = matches[0];
          const niceName = formatProductTitle(only.descripcion);
          if (!only.hasValidPrice) {
            segments.push(
              `Tenemos *${niceName}* en catálogo, con precio sujeto a consulta directa. Puedes consultarlo abajo por WhatsApp:`
            );
          } else if (only.cantidadCaja > 1) {
            segments.push(
              `Sí, disponible *${niceName}*:\n• *Caja (x${only.cantidadCaja}):* ${formatUsd(
                only.precioCaja
              )} (${formatUsd(only.precioUnidad)} c/u)\n\nSi deseas agregarlo a tu pedido, ajusta la cantidad abajo:`
            );
          } else {
            segments.push(
              `Sí, disponible *${niceName}* a *${formatUsd(only.precioUnidad)}* la unidad. Puedes agregarlo abajo si deseas armar pedido:`
            );
          }
        } else {
          const header = strictRes.isRepresentativeSlice
            ? `En *${
                strictRes.requestedTipo ? TYPE_DISPLAY_LABELS[strictRes.requestedTipo] : "el catálogo"
              }* tenemos ${strictRes.totalMatches} opciones. Te muestro ${
                matches.length
              } representativas de menor a mayor precio:`
            : `Opciones disponibles (${catalog.lista}):`;
          segments.push(`${header}\n\n${formatRepresentativeSummaryLines(matches)}`);
          if (strictRes.secondaryNote) segments.push(strictRes.secondaryNote);
          if (strictRes.isRepresentativeSlice) {
            segments.push("¿Buscas alguna marca o presupuesto en particular?");
          }
        }

        return {
          updatedCart: workingCart,
          updatedContext: {
            lastProducts: matches,
            lastMode: intent.mode,
          },
          botMessage: {
            id: createId(),
            sender: "bot",
            timestamp: Date.now(),
            text: segments.join("\n\n"),
            products: matches.map((item) => ({
              item,
              defaultMode: item.cantidadCaja <= 1 ? "unidad" : intent.mode,
              defaultQuantity: intent.quantity,
            })),
            chips: getDefaultChips(workingCart.length > 0),
          },
        };
      }
    }
  }

  // Caso D: Múltiples cláusulas (ej. "2 cajas de Cacique 0.75 y 1 Polar lata")
  const addedDescriptions: string[] = [];
  const suggestedMap = new Map<string, SuggestedProductAction>();
  const unresolvedClauses: string[] = [];
  let hadPriceInquiry = PRICE_INQUIRY_REGEX.test(normalized);
  let fallbackCategoryHint: string | null = null;

  for (const clause of clauses.length > 0 ? clauses : [trimmed]) {
    const {
      quantity,
      mode,
      hasExplicitQuantity,
      hasExplicitOrderVerb,
      hasPriceInquiry: clauseIsPriceInquiry,
      searchText,
    } = extractClauseIntent(clause);
    if (clauseIsPriceInquiry) hadPriceInquiry = true;

    const cleanQuery = searchText || clause;
    if (extractMeaningfulTokens(cleanQuery).length === 0) {
      continue;
    }

    const matches = searchCatalogItems(cleanQuery, 6);

    if (matches.length === 0) {
      const catHint = findCategoryMention(cleanQuery);
      if (catHint && !fallbackCategoryHint) {
        fallbackCategoryHint = catHint;
      } else {
        unresolvedClauses.push(clause);
      }
      continue;
    }

    const topMatch = matches[0];
    const shouldAutoAdd =
      (hasExplicitOrderVerb || (hasExplicitQuantity && !clauseIsPriceInquiry)) &&
      matches.length === 1 &&
      topMatch.hasValidPrice;

    if (shouldAutoAdd) {
      workingCart = mergeIntoCart(workingCart, topMatch, mode, quantity);
      const effectiveMode = topMatch.cantidadCaja <= 1 ? "unidad" : mode;
      const unitPrice = effectiveMode === "caja" ? topMatch.precioCaja : topMatch.precioUnidad;
      const modeText =
        effectiveMode === "caja" ? `caja (x${topMatch.cantidadCaja})` : "unidad";
      addedDescriptions.push(
        `• ${quantity} x *${formatProductTitle(topMatch.descripcion)}* (${modeText}) — ${formatUsd(unitPrice * quantity)}`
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
    if (operationalQuery) {
      segments.push(operationalQuery.reply);
    }
    if (addedDescriptions.length > 0) {
      segments.push(`Agregué a tu cotización:\n${addedDescriptions.join("\n")}`);
    }
    if (suggestedProducts.length > 0) {
      segments.push(
        hadPriceInquiry
          ? `Opciones disponibles (${catalog.lista}):\n\n${formatRepresentativeSummaryLines(
              suggestedProducts.map((s) => s.item)
            )}`
          : `Encontré estas opciones disponibles:\n\n${formatRepresentativeSummaryLines(
              suggestedProducts.map((s) => s.item)
            )}`
      );
    }
    if (unresolvedClauses.length > 0 && (addedDescriptions.length > 0 || suggestedProducts.length > 0)) {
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
      updatedContext: {
        lastProducts: suggestedProducts.map((s) => s.item),
      },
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

  // 8. Si preguntó por una marca no disponible dentro de una categoría conocida (ej: "cerveza regional")
  const catFallback = fallbackCategoryHint ?? findCategoryMention(trimmed);
  if (catFallback) {
    const page = getItemsByCategory(catFallback, 6, 0);
    if (page.items.length > 0) {
      return {
        updatedCart: workingCart,
        updatedContext: {
          lastProducts: page.items,
          lastCategory: catFallback,
          lastCategoryOffset: 0,
        },
        botMessage: {
          id: createId(),
          sender: "bot",
          timestamp: Date.now(),
          text: `No tenemos esa marca exacta en lista ahora mismo, pero estas son las opciones disponibles en *${catFallback}* (${catalog.lista}):`,
          products: page.items.map((item) => ({
            item,
            defaultMode: item.cantidadCaja > 1 ? "caja" : "unidad",
            defaultQuantity: 1,
          })),
          inlineOptions: page.hasMore ? [{ label: "Ver más opciones", query: "Ver más" }] : undefined,
          chips: getDefaultChips(workingCart.length > 0),
        },
      };
    }
  }

  // 9. Fallback claro cuando no hubo coincidencia, evitando respuestas aleatorias
  const looksLikeOffTopicChatter =
    /\b(chiste|clima|tiempo|lluvia|futbol|partido|musica|cancion|amor|novia|novio|sueno|hambre|dormir|jaja|jeje|xd)\b/.test(
      normalized
    ) || extractMeaningfulTokens(trimmed).length === 0;

  if (looksLikeOffTopicChatter) {
    return {
      updatedCart: workingCart,
      updatedContext: context,
      botMessage: {
        id: createId(),
        sender: "bot",
        timestamp: Date.now(),
        text: `Por aquí te atiendo exclusivamente con precios, disponibilidad, horarios, pagos y pedidos de *${BUSINESS_CONFIG.name}*. ¿Qué producto o dato de la tienda quieres consultar?`,
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  return {
    updatedCart: workingCart,
    updatedContext: context,
    botMessage: {
      id: createId(),
      sender: "bot",
      timestamp: Date.now(),
      text: `No encontré *"${trimmed}"* en la lista actual.\n\nPrueba escribiendo solo la marca (ej. *Cacique*, *Polar*, *Zulia*, *Cartujo*, *Buchanan's*), explora las categorías o consúltanos directo si buscas una presentación especial:`,
      directAction: {
        label: "Consultar disponibilidad por WhatsApp",
        url: buildTaggedWhatsAppUrl(
          "DISPONIBILIDAD",
          `Hola, busqué "${trimmed}" en el catálogo web y quiero consultar si tienen disponibilidad y precio.`
        ),
      },
      chips: getDefaultChips(workingCart.length > 0),
    },
  };
}

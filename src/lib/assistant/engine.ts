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
  extractMeaningfulTokens,
  findCategoryMention,
  findMatchingCategory,
  getBudgetItems,
  getEventRecommendationItems,
  getItemsByCategory,
  getPromoItems,
  searchCatalogItems,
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

function getDefaultChips(hasItems: boolean): QuickChip[] {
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

function detectOperationalQuery(
  rawQuery: string,
  normalized: string
): { reply: string; directAction?: { label: string; url: string } } | null {
  const asksStoreSummary =
    /\b(horarios? y pagos?|info tienda|informacion de la tienda|como comprar|como pedir|reglas|condiciones)\b/.test(
      normalized
    );

  const asksLocationOrHours =
    /\b(horario|horarios|hora|horas|abren|cierran|abierto|atienden|direccion|ubicacion|ubicados|donde estan|donde quedan|llegar|trujillo|instagram|redes)\b/.test(
      normalized
    );

  const asksPayments =
    /\b(pago|pagos|pagar|cashea|zelle|pago movil|pagomovil|efectivo|divisas|transferencia|punto|bcv|tasa|bolivares|bs|mayor|minimo)\b/.test(
      normalized
    );

  const asksDelivery =
    /\b(delivery|envio|envios|despacho|domicilio|llevan|entrega|entregas|retiro|tienda|zona|zonas)\b/.test(
      normalized
    );

  const asksHuman =
    /\b(asesor|humano|persona|vendedor|hablar con|telefono|numero|whatsapp|contacto)\b/.test(
      normalized
    );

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
    return {
      reply: [
        `*Información de ${BUSINESS_CONFIG.name} (${BUSINESS_CONFIG.city}):*`,
        `• *Dirección:* ${BUSINESS_CONFIG.address}`,
        `• *Horario:* ${BUSINESS_CONFIG.hours}`,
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
    return {
      reply: [
        `*Ubicación y horario de ${BUSINESS_CONFIG.name}:*`,
        `• *Dirección:* ${BUSINESS_CONFIG.address}`,
        `• *Horario:* ${BUSINESS_CONFIG.hours}`,
        `• *Despacho:* ${BUSINESS_CONFIG.deliverySummary}`,
        `• *Instagram:* ${BUSINESS_CONFIG.instagram}`,
      ].join("\n"),
    };
  }

  if (asksPayments) {
    return {
      reply: [
        `*Métodos de pago aceptados:*`,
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

  // 3. Ver categorías disponibles
  if (/\b(ver categorias|categorias|que venden|menu|catalogo)\b/.test(normalized)) {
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
    const nextOffset = (context.lastCategoryOffset ?? 0) + 8;
    const page = getItemsByCategory(context.lastCategory, 8, nextOffset);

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

  // 4. Consultas operativas (horarios, dirección, entregas, métodos de pago, tasa BCV)
  const operationalQuery = detectOperationalQuery(trimmed, normalized);
  const potentialProductsDirect = searchCatalogItems(trimmed, 5);
  if (operationalQuery && potentialProductsDirect.length === 0) {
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

  // 4.5 Promociones y combos del catálogo
  if (/\b(promo|promocion|promociones|oferta|ofertas|descuento|descuentos|obsequio)\b/.test(normalized)) {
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
  if (budgetIntent) {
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

    // Cambio solo de modalidad ("¿y por unidad?", "¿a cómo la caja?") sobre lo último mostrado
    const remainingTokens = extractMeaningfulTokens(clauseData.searchText);
    const asksModeSwitch =
      remainingTokens.length === 0 && (BOX_MODE_REGEX.test(normalized) || UNIT_MODE_REGEX.test(normalized));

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

    // Referencia a presentación/detalle dentro de los últimos productos (ej: "y el de litro?", "el de 0.75")
    if (remainingTokens.length > 0 && potentialProductsDirect.length === 0) {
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

  // 6. Búsqueda por categoría exacta o alias (ej. "Rones", "Whisky", "Birras")
  const matchedCategory = findMatchingCategory(trimmed);
  if (matchedCategory) {
    const page = getItemsByCategory(matchedCategory, 8, 0);
    const suggested: SuggestedProductAction[] = page.items.map((item) => ({
      item,
      defaultMode: item.cantidadCaja > 1 ? "caja" : "unidad",
      defaultQuantity: 1,
    }));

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
        text: `Estos son productos disponibles en *${matchedCategory}* (${catalog.lista}). Puedes revisar sus precios por caja/unidad o agregarlos si quieres armar pedido:`,
        products: suggested,
        inlineOptions: page.hasMore ? [{ label: "Ver más opciones", query: "Ver más" }] : undefined,
        chips: getDefaultChips(workingCart.length > 0),
      },
    };
  }

  // 7. Procesamiento multi-ítem o consulta rápida de precio y disponibilidad
  const clauses = trimmed
    .split(/\s*(?:,|\n|\+|\sy\s)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const addedDescriptions: string[] = [];
  const suggestedMap = new Map<string, SuggestedProductAction>();
  const unresolvedClauses: string[] = [];
  let hadPriceInquiry = PRICE_INQUIRY_REGEX.test(normalized);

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
      unresolvedClauses.push(clause);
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
    if (addedDescriptions.length > 0) {
      segments.push(`Agregué a tu cotización:\n${addedDescriptions.join("\n")}`);
    }
    if (suggestedProducts.length > 0) {
      if (suggestedProducts.length === 1) {
        const only = suggestedProducts[0].item;
        const niceName = formatProductTitle(only.descripcion);
        if (!only.hasValidPrice) {
          segments.push(
            `Tenemos *${niceName}* en catálogo, con precio sujeto a consulta directa. Puedes consultarlo abajo por WhatsApp:`
          );
        } else if (only.cantidadCaja > 1) {
          segments.push(
            `Sí, disponible *${niceName}*:\n• *Caja (x${only.cantidadCaja}):* ${formatUsd(only.precioCaja)} (${formatUsd(only.precioUnidad)} c/u)\n\nSi deseas agregarlo a tu pedido, ajusta la cantidad abajo:`
          );
        } else {
          segments.push(
            `Sí, disponible *${niceName}* a *${formatUsd(only.precioUnidad)}* la unidad. Puedes agregarlo abajo si deseas armar pedido:`
          );
        }
      } else {
        segments.push(
          hadPriceInquiry
            ? `Sí, tenemos estas opciones disponibles (${catalog.lista}). Puedes revisar caja o unidad y agregarlas si deseas armar tu pedido:`
            : "Encontré estas opciones disponibles. Revisa el precio por caja/unidad o agrégalas con un toque:"
        );
      }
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

  // 8. Fallback claro cuando no hubo coincidencia, con consulta directa etiquetada
  return {
    updatedCart: workingCart,
    updatedContext: context,
    botMessage: {
      id: createId(),
      sender: "bot",
      timestamp: Date.now(),
      text: `No encontré *"${trimmed}"* en la lista actual.\n\nPrueba escribiendo solo la marca (ej. *Cacique*, *Polar*, *Cartujo*, *Buchanan's*, *Caroreña*), explora las categorías o consúltanos directo si buscas una presentación especial:`,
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

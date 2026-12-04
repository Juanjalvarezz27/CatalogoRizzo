// Motor determinista de cálculo de cotizaciones y generación de enlace WhatsApp.

import {
  ASSISTANT_BUSINESS_RULES,
  BUSINESS_CONFIG,
  buildTaggedWhatsAppUrl,
} from "@/config/business";
import { getAssistantCatalog } from "./catalogAdapter";
import type { QuoteLineItem, QuotePreferences, QuoteSummary, SaleMode } from "./types";

export interface CartDraftItem {
  itemId: string;
  mode: SaleMode;
  quantity: number;
}

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

function fromCents(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

export function formatUsd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

/** Normaliza nombres en mayúsculas del catálogo a Title Case preservando unidades en litros. */
export function formatProductTitle(str: string): string {
  return str
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
    .replace(/(\d)l\b/gi, "$1L");
}

export function buildQuoteSummary(
  draftItems: CartDraftItem[],
  prefs?: QuotePreferences
): QuoteSummary {
  const { itemsById } = getAssistantCatalog();
  const lines: QuoteLineItem[] = [];
  let totalCents = 0;
  let totalItemsCount = 0;

  for (const draft of draftItems) {
    if (draft.quantity <= 0) continue;
    const item = itemsById.get(draft.itemId);
    if (!item || !item.hasValidPrice) continue;

    // Respeta caja x1 como unidad para evitar confusiones en la presentación.
    const effectiveMode: SaleMode = item.cantidadCaja <= 1 ? "unidad" : draft.mode;
    const unitPrice = effectiveMode === "caja" ? item.precioCaja : item.precioUnidad;
    const lineCents = toCents(unitPrice) * draft.quantity;

    totalCents += lineCents;
    totalItemsCount += draft.quantity;

    lines.push({
      itemId: item.id,
      descripcion: item.descripcion,
      categoria: item.categoria,
      mode: effectiveMode,
      quantity: draft.quantity,
      cantidadCaja: item.cantidadCaja,
      unitPrice,
      subtotal: fromCents(lineCents),
    });
  }

  const totalUsd = fromCents(totalCents);
  const whatsappUrl = buildQuoteWhatsAppUrl(lines, totalUsd, prefs);

  return {
    lines,
    totalItemsCount,
    totalUsd,
    whatsappUrl,
  };
}

export function buildQuoteBodyLines(
  lines: QuoteLineItem[],
  totalUsd: number,
  prefs?: QuotePreferences
): string[] {
  const detailLines = lines.map((line, index) => {
    const modeLabel =
      line.mode === "caja"
        ? `Caja (x${line.cantidadCaja})`
        : line.cantidadCaja <= 1
        ? "Botella / Unidad"
        : "Unidad";

    return `${index + 1}. ${line.quantity} x ${line.descripcion} [${modeLabel}] — ${formatUsd(line.unitPrice)} c/u = *${formatUsd(line.subtotal)}*`;
  });

  const prefLines: string[] = [];
  if (prefs?.deliveryMethod) {
    prefLines.push(
      `*Entrega:* ${
        prefs.deliveryMethod === "delivery"
          ? `Delivery (${BUSINESS_CONFIG.city})`
          : `Retiro en tienda (${BUSINESS_CONFIG.address})`
      }`
    );
  }
  if (prefs?.paymentMethod) {
    prefLines.push(`*Método de pago:* ${prefs.paymentMethod}`);
  }

  return [
    ...detailLines,
    "",
    `*Total estimado:* ${formatUsd(totalUsd)} USD`,
    ...(prefLines.length > 0 ? prefLines : []),
    `_${ASSISTANT_BUSINESS_RULES.exchangeNote}_`,
  ];
}

export function buildPlainTextQuote(
  summary: QuoteSummary,
  prefs?: QuotePreferences
): string {
  const body = buildQuoteBodyLines(summary.lines, summary.totalUsd, prefs)
    .map((line) => line.replace(/[*_]/g, ""))
    .join("\n");
  return `Cotización ${BUSINESS_CONFIG.name} (${BUSINESS_CONFIG.city}):\n\n${body}`;
}

export function buildQuoteWhatsAppUrl(
  lines: QuoteLineItem[],
  totalUsd: number,
  prefs?: QuotePreferences
): string {
  if (lines.length === 0) {
    return buildTaggedWhatsAppUrl(
      "CONSULTA DE PRECIO",
      "Hola, vengo del catálogo web y quiero consultar precios al mayor."
    );
  }

  const message = [
    `Hola *${BUSINESS_CONFIG.name}*, armé este pedido desde el Catálogo Web:`,
    "",
    ...buildQuoteBodyLines(lines, totalUsd, prefs),
    "",
    "Quedo atento para confirmar disponibilidad y despacho.",
  ].join("\n");

  return buildTaggedWhatsAppUrl("PEDIDO WEB", message);
}

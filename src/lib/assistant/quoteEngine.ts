// Motor determinista de cálculo de cotizaciones y generación de enlace WhatsApp.

import { ASSISTANT_BUSINESS_RULES, buildDirectWhatsAppUrl } from "@/config/business";
import { getAssistantCatalog } from "./catalogAdapter";
import type { QuoteLineItem, QuoteSummary, SaleMode } from "./types";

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

export function buildQuoteSummary(draftItems: CartDraftItem[]): QuoteSummary {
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
  const whatsappUrl = buildQuoteWhatsAppUrl(lines, totalUsd);

  return {
    lines,
    totalItemsCount,
    totalUsd,
    whatsappUrl,
  };
}

export function buildQuoteWhatsAppUrl(lines: QuoteLineItem[], totalUsd: number): string {
  if (lines.length === 0) {
    return buildDirectWhatsAppUrl("Hola Licorería Rizzo, quiero consultar precios y hacer un pedido.");
  }

  const detailLines = lines.map((line, index) => {
    const modeLabel =
      line.mode === "caja"
        ? `Caja (x${line.cantidadCaja})`
        : line.cantidadCaja <= 1
        ? "Botella / Unidad"
        : "Unidad";

    return `${index + 1}. ${line.quantity} x ${line.descripcion} [${modeLabel}] — ${formatUsd(line.unitPrice)} c/u = *${formatUsd(line.subtotal)}*`;
  });

  const message = [
    "Hola *Licorería Rizzo*, armé esta cotización desde su Asistente Web:",
    "",
    ...detailLines,
    "",
    `*Total estimado:* ${formatUsd(totalUsd)} USD`,
    `_${ASSISTANT_BUSINESS_RULES.exchangeNote}_`,
    "",
    "Quedo atento para confirmar disponibilidad, pago y entrega.",
  ].join("\n");

  return buildDirectWhatsAppUrl(message);
}

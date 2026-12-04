"use client";

import { ExternalLink, Trash2 } from "lucide-react";
import { ASSISTANT_BUSINESS_RULES } from "@/config/business";
import { formatUsd } from "@/lib/assistant/quoteEngine";
import type { QuoteSummary, SaleMode } from "@/lib/assistant/types";

interface AssistantQuoteCardProps {
  summary: QuoteSummary;
  onRemoveLine?: (itemId: string, mode: SaleMode) => void;
}

export default function AssistantQuoteCard({
  summary,
  onRemoveLine,
}: AssistantQuoteCardProps) {
  if (summary.lines.length === 0) return null;

  return (
    <div className="rounded-2xl bg-night-900 p-3.5 ring-1 ring-gold-400/35">
      <div className="flex items-center justify-between border-b border-white/10 pb-2">
        <span className="font-montserrat text-xs font-bold uppercase tracking-wider text-gold-400">
          Cotización armada
        </span>
        <span className="font-poppins text-[11px] text-white/60">
          {summary.totalItemsCount} {summary.totalItemsCount === 1 ? "ítem" : "ítems"}
        </span>
      </div>

      <ul className="mt-2.5 space-y-2">
        {summary.lines.map((line) => (
          <li
            key={`${line.itemId}-${line.mode}`}
            className="flex items-start justify-between gap-2 text-xs"
          >
            <div className="min-w-0 flex-1">
              <p className="font-poppins font-medium text-white/90 leading-snug">
                {line.quantity} x {line.descripcion}
              </p>
              <p className="font-poppins text-[10px] text-white/55">
                {line.mode === "caja" ? `Caja (x${line.cantidadCaja})` : "Unidad"} •{" "}
                {formatUsd(line.unitPrice)} c/u
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-montserrat font-bold text-gold-300">
                {formatUsd(line.subtotal)}
              </span>
              {onRemoveLine && (
                <button
                  type="button"
                  onClick={() => onRemoveLine(line.itemId, line.mode)}
                  aria-label="Quitar producto"
                  className="rounded-lg p-1 text-white/40 transition-colors hover:bg-white/10 hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
        <span className="font-poppins text-xs font-medium text-white/75">
          Total estimado (USD)
        </span>
        <span className="font-montserrat text-base font-extrabold text-gold-400">
          {formatUsd(summary.totalUsd)}
        </span>
      </div>

      <p className="mt-1 font-poppins text-[10px] text-white/50">
        {ASSISTANT_BUSINESS_RULES.exchangeNote}
      </p>

      <a
        href={summary.whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 font-montserrat text-xs font-bold text-white shadow-lg shadow-[#25D366]/20 transition-all hover:bg-[#20bd5a]"
      >
        <span>Enviar pedido por WhatsApp</span>
        <ExternalLink className="h-3.5 w-3.5" />
      </a>
    </div>
  );
}

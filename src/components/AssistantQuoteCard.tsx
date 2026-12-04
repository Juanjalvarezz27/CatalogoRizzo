"use client";

import { useState } from "react";
import { ArrowUpRight, Check, Copy, ReceiptText, Trash2 } from "lucide-react";
import { ASSISTANT_BUSINESS_RULES, BUSINESS_CONFIG } from "@/config/business";
import {
  buildPlainTextQuote,
  buildQuoteWhatsAppUrl,
  formatProductTitle,
  formatUsd,
} from "@/lib/assistant/quoteEngine";
import type { DeliveryMethod, QuotePreferences, QuoteSummary, SaleMode } from "@/lib/assistant/types";

interface AssistantQuoteCardProps {
  summary: QuoteSummary;
  preferences?: QuotePreferences;
  onPreferencesChange?: (prefs: QuotePreferences) => void;
  onRemoveLine?: (itemId: string, mode: SaleMode) => void;
}

export default function AssistantQuoteCard({
  summary,
  preferences,
  onPreferencesChange,
  onRemoveLine,
}: AssistantQuoteCardProps) {
  const [localDelivery, setLocalDelivery] = useState<DeliveryMethod>("tienda");
  const [localPayment, setLocalPayment] = useState<string>(BUSINESS_CONFIG.paymentMethods[0]);
  const [copied, setCopied] = useState(false);

  if (summary.lines.length === 0) return null;

  const activeDelivery = preferences?.deliveryMethod ?? localDelivery;
  const activePayment = preferences?.paymentMethod ?? localPayment;
  const effectivePrefs: QuotePreferences = {
    deliveryMethod: activeDelivery,
    paymentMethod: activePayment,
  };

  const setDelivery = (deliveryMethod: DeliveryMethod) => {
    setLocalDelivery(deliveryMethod);
    onPreferencesChange?.({ ...effectivePrefs, deliveryMethod });
  };

  const setPayment = (paymentMethod: string) => {
    setLocalPayment(paymentMethod);
    onPreferencesChange?.({ ...effectivePrefs, paymentMethod });
  };

  const dynamicWhatsappUrl = buildQuoteWhatsAppUrl(
    summary.lines,
    summary.totalUsd,
    effectivePrefs
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainTextQuote(summary, effectivePrefs));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Fallback silencioso si el navegador restringe el portapapeles.
    }
  };

  return (
    <div className="rounded-2xl bg-[#111114] p-2 ring-1 ring-white/[0.08]">
      {/* ── Cabecera de la cotización ── */}
      <div className="flex items-center justify-between px-1.5 pb-2 pt-0.5">
        <div className="flex items-center gap-1.5">
          <ReceiptText className="h-3.5 w-3.5 text-gold-400" />
          <span className="font-montserrat text-[10.5px] font-bold uppercase tracking-[0.18em] text-gold-300/90">
            Cotización armada
          </span>
        </div>
        <span className="rounded-full bg-gold-500/10 px-2 py-0.5 font-poppins text-[10px] font-medium text-gold-300/85 ring-1 ring-gold-400/20">
          {summary.totalItemsCount} {summary.totalItemsCount === 1 ? "ítem" : "ítems"}
        </span>
      </div>

      {/* ── Cards individuales de cada producto ── */}
      <ul className="space-y-1.5">
        {summary.lines.map((line) => (
          <li
            key={`${line.itemId}-${line.mode}`}
            className="flex items-start justify-between gap-2.5 rounded-xl bg-[#1a1a1f] px-3 py-2.5 ring-1 ring-white/[0.07] transition-colors hover:ring-white/[0.12]"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-start gap-1.5">
                <span className="mt-0.5 inline-flex shrink-0 items-center rounded-md bg-gold-500/10 px-1.5 py-0.5 font-montserrat text-[10px] font-bold text-gold-300 ring-1 ring-gold-400/20">
                  {line.quantity}x
                </span>
                <p className="font-montserrat text-[12.5px] font-semibold leading-snug text-white/95">
                  {formatProductTitle(line.descripcion)}
                </p>
              </div>
              <p className="mt-1 font-poppins text-[10.5px] text-white/45">
                {line.mode === "caja" ? `Caja (x${line.cantidadCaja})` : "Unidad"} ·{" "}
                {formatUsd(line.unitPrice)} c/u
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <span className="font-montserrat text-[12.5px] font-bold text-white/95">
                {formatUsd(line.subtotal)}
              </span>
              {onRemoveLine && (
                <button
                  type="button"
                  onClick={() => onRemoveLine(line.itemId, line.mode)}
                  aria-label="Quitar producto"
                  className="rounded-lg p-1 text-white/30 transition-colors hover:bg-white/[0.06] hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {/* ── Opciones de entrega y pago ── */}
      <div className="mt-1.5 space-y-2 rounded-xl bg-[#16161b] p-3 ring-1 ring-white/[0.07]">
        <div>
          <span className="mb-1 block font-poppins text-[10px] font-medium uppercase tracking-wider text-white/40">
            Entrega
          </span>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#101013] p-0.5 ring-1 ring-white/[0.07]">
            <button
              type="button"
              onClick={() => setDelivery("tienda")}
              className={`rounded-md px-2 py-1 font-poppins text-[10.5px] transition-all ${
                activeDelivery === "tienda"
                  ? "bg-gold-500/15 font-semibold text-gold-300 ring-1 ring-gold-400/35"
                  : "text-white/50 hover:text-white/85"
              }`}
            >
              Retiro en tienda
            </button>
            <button
              type="button"
              onClick={() => setDelivery("delivery")}
              className={`rounded-md px-2 py-1 font-poppins text-[10.5px] transition-all ${
                activeDelivery === "delivery"
                  ? "bg-gold-500/15 font-semibold text-gold-300 ring-1 ring-gold-400/35"
                  : "text-white/50 hover:text-white/85"
              }`}
            >
              Delivery Trujillo
            </button>
          </div>
        </div>

        <div>
          <span className="mb-1 block font-poppins text-[10px] font-medium uppercase tracking-wider text-white/40">
            Método de pago
          </span>
          <div className="flex flex-wrap gap-1">
            {BUSINESS_CONFIG.paymentMethods.map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => setPayment(method)}
                className={`rounded-md px-2 py-0.5 font-poppins text-[10px] transition-all ${
                  activePayment === method
                    ? "bg-gold-500/15 font-semibold text-gold-300 ring-1 ring-gold-400/35"
                    : "bg-[#101013] text-white/50 ring-1 ring-white/[0.07] hover:text-white/85"
                }`}
              >
                {method}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Bloque resumen de total, copia y envío ── */}
      <div className="mt-1.5 rounded-xl bg-[#16161b] p-3 ring-1 ring-white/[0.07]">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-poppins text-xs font-medium text-white/60">
            Total estimado (USD)
          </span>
          <span className="font-montserrat text-lg font-extrabold tracking-tight text-gradient-gold">
            {formatUsd(summary.totalUsd)}
          </span>
        </div>

        <p className="mt-1 font-poppins text-[10px] leading-relaxed text-white/40">
          {ASSISTANT_BUSINESS_RULES.exchangeNote}
        </p>

        <div className="mt-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopy}
            title="Copiar cotización"
            aria-label="Copiar cotización"
            className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 font-poppins text-[11px] font-medium ring-1 transition-all ${
              copied
                ? "bg-emerald-500/15 text-emerald-300 ring-emerald-400/35"
                : "bg-[#101013] text-white/75 ring-white/10 hover:bg-[#1c1c22] hover:text-white"
            }`}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? "Copiado" : "Copiar"}</span>
          </button>

          <a
            href={dynamicWhatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex h-9 flex-1 items-center justify-between gap-2 rounded-xl bg-[#101013] px-3.5 ring-1 ring-white/10 transition-all hover:bg-[#1c1c22] hover:ring-gold-400/40"
          >
            <span className="flex items-center gap-2 font-montserrat text-xs font-semibold text-white/95">
              <svg
                className="h-4 w-4 shrink-0 text-[#25D366]"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
              </svg>
              <span>Enviar por WhatsApp</span>
            </span>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-white/40 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-gold-300" />
          </a>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { Check, MessageCircle, Minus, Package, Plus, ShoppingBag } from "lucide-react";
import { buildDirectWhatsAppUrl } from "@/config/business";
import { formatUsd } from "@/lib/assistant/quoteEngine";
import type { AssistantItem, SaleMode } from "@/lib/assistant/types";

interface AssistantProductCardProps {
  item: AssistantItem;
  defaultMode: SaleMode;
  defaultQuantity: number;
  onAdd: (item: AssistantItem, mode: SaleMode, quantity: number) => void;
}

export default function AssistantProductCard({
  item,
  defaultMode,
  defaultQuantity,
  onAdd,
}: AssistantProductCardProps) {
  const canChooseBox = item.cantidadCaja > 1;
  const [mode, setMode] = useState<SaleMode>(canChooseBox ? defaultMode : "unidad");
  const [quantity, setQuantity] = useState<number>(Math.max(1, defaultQuantity));
  const [justAdded, setJustAdded] = useState(false);

  const activePrice = mode === "caja" ? item.precioCaja : item.precioUnidad;
  const subtotal = activePrice * quantity;

  const handleAddClick = () => {
    onAdd(item, mode, quantity);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1200);
  };

  return (
    <div className="rounded-2xl bg-night-900 p-3 ring-1 ring-white/10">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <span className="block font-poppins text-[10px] font-semibold uppercase tracking-wider text-gold-400">
            {item.categoria}
          </span>
          <h4 className="mt-0.5 font-montserrat text-xs font-bold leading-snug text-white">
            {item.descripcion}
          </h4>
        </div>
        {canChooseBox && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-night-800 px-2 py-0.5 font-poppins text-[10px] font-semibold text-white/80 ring-1 ring-white/10">
            <Package className="h-3 w-3 text-gold-400" />
            x{item.cantidadCaja}
          </span>
        )}
      </div>

      {item.hasValidPrice ? (
        <>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            {canChooseBox ? (
              <div className="inline-flex rounded-xl bg-night-950 p-0.5 ring-1 ring-white/10">
                <button
                  type="button"
                  onClick={() => setMode("caja")}
                  className={`rounded-lg px-2.5 py-1 font-poppins text-[11px] font-semibold transition-colors ${
                    mode === "caja"
                      ? "bg-gold-400 text-night-950"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  Caja {formatUsd(item.precioCaja)}
                </button>
                <button
                  type="button"
                  onClick={() => setMode("unidad")}
                  className={`rounded-lg px-2.5 py-1 font-poppins text-[11px] font-semibold transition-colors ${
                    mode === "unidad"
                      ? "bg-gold-400 text-night-950"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  Unid. {formatUsd(item.precioUnidad)}
                </button>
              </div>
            ) : (
              <span className="font-poppins text-xs font-semibold text-gold-300">
                Unidad: {formatUsd(item.precioUnidad)}
              </span>
            )}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/5 pt-2.5">
            <div className="flex items-center gap-1.5 rounded-xl bg-night-950 px-1.5 py-1 ring-1 ring-white/10">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Disminuir cantidad"
                className="flex h-6 w-6 items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[1.5rem] text-center font-montserrat text-xs font-bold text-white">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(999, q + 1))}
                aria-label="Aumentar cantidad"
                className="flex h-6 w-6 items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAddClick}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 font-poppins text-xs font-semibold transition-all ${
                justAdded
                  ? "bg-emerald-500 text-white"
                  : "bg-gold-400/15 text-gold-300 ring-1 ring-gold-400/40 hover:bg-gold-400 hover:text-night-950"
              }`}
            >
              {justAdded ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Agregado</span>
                </>
              ) : (
                <>
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>Agregar ({formatUsd(subtotal)})</span>
                </>
              )}
            </button>
          </div>
        </>
      ) : (
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/5 pt-2.5">
          <span className="font-poppins text-[11px] text-white/60">
            Precio sujeto a consulta directa
          </span>
          <a
            href={buildDirectWhatsAppUrl(
              `Hola Licorería Rizzo, quiero consultar el precio y disponibilidad de: ${item.descripcion}`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366]/15 px-3 py-1.5 font-poppins text-[11px] font-semibold text-[#25D366] ring-1 ring-[#25D366]/40 hover:bg-[#25D366] hover:text-white"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Consultar
          </a>
        </div>
      )}
    </div>
  );
}

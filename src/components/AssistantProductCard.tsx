"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Check, MessageCircle, Minus, Plus } from "lucide-react";
import { buildTaggedWhatsAppUrl } from "@/config/business";
import { formatProductTitle, formatUsd } from "@/lib/assistant/quoteEngine";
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
    <div className="rounded-2xl bg-[#18181d] p-4 ring-1 ring-white/[0.09] shadow-lg shadow-black/30 transition-all hover:bg-[#1c1c22] hover:ring-gold-400/30">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {item.imagenUrl && (
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-white p-1.5 shadow-sm ring-1 ring-white/10">
              <Image
                src={item.imagenUrl}
                alt={item.descripcion}
                width={48}
                height={48}
                unoptimized
                className="h-full w-full object-contain mix-blend-multiply"
              />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <span className="block font-poppins text-[9.5px] font-bold uppercase tracking-[0.2em] text-gold-300/80">
              {item.categoria}
            </span>
            <h4 className="mt-0.5 font-montserrat text-[13.5px] font-semibold leading-snug tracking-tight text-white/95 line-clamp-2">
              {formatProductTitle(item.descripcion)}
            </h4>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
          {canChooseBox && (
            <span className="rounded-full bg-gold-500/10 px-2.5 py-0.5 font-poppins text-[10.5px] font-medium text-gold-300/90 ring-1 ring-gold-400/20">
              x{item.cantidadCaja} u.
            </span>
          )}
          {item.productId && (
            <Link
              href={`/producto/${item.productId}`}
              title="Ver detalle en catálogo"
              aria-label={`Ver ${formatProductTitle(item.descripcion)} en catálogo`}
              className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#111115] text-white/50 ring-1 ring-white/10 transition-colors hover:text-gold-300 hover:ring-gold-400/35"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </div>

      {item.hasValidPrice ? (
        <>
          <div className="mt-3.5">
            {canChooseBox ? (
              <div className="grid w-full grid-cols-2 gap-1.5 rounded-xl bg-[#111115] p-1 ring-1 ring-white/[0.07]">
                <button
                  type="button"
                  onClick={() => setMode("caja")}
                  className={`rounded-lg px-2.5 py-1.5 text-center font-poppins text-xs transition-all ${
                    mode === "caja"
                      ? "bg-gold-500/15 font-semibold text-gold-300 ring-1 ring-gold-400/35"
                      : "font-normal text-white/50 hover:text-white/85"
                  }`}
                >
                  Caja {formatUsd(item.precioCaja)}
                </button>
                <button
                  type="button"
                  onClick={() => setMode("unidad")}
                  className={`rounded-lg px-2.5 py-1.5 text-center font-poppins text-xs transition-all ${
                    mode === "unidad"
                      ? "bg-gold-500/15 font-semibold text-gold-300 ring-1 ring-gold-400/35"
                      : "font-normal text-white/50 hover:text-white/85"
                  }`}
                >
                  Unid. {formatUsd(item.precioUnidad)}
                </button>
              </div>
            ) : (
              <div className="inline-flex rounded-xl bg-[#111115] px-3 py-1.5 ring-1 ring-white/[0.07]">
                <span className="font-poppins text-xs font-semibold text-gold-300">
                  Unidad {formatUsd(item.precioUnidad)}
                </span>
              </div>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2.5">
            <div className="flex h-8 items-center gap-1 rounded-xl bg-[#111115] px-1.5 ring-1 ring-white/[0.08] text-white/70">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Disminuir cantidad"
                className="flex h-6 w-6 items-center justify-center rounded-lg transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[1.5rem] text-center font-montserrat text-xs font-semibold text-white/95">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(999, q + 1))}
                aria-label="Aumentar cantidad"
                className="flex h-6 w-6 items-center justify-center rounded-lg transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAddClick}
              className={`inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 font-poppins text-xs font-semibold transition-all ${
                justAdded
                  ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40"
                  : "bg-[#111115] text-white/90 ring-1 ring-white/10 hover:bg-[#24242b] hover:text-gold-300 hover:ring-gold-400/35"
              }`}
            >
              {justAdded ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Agregado</span>
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" />
                  <span>Agregar · {formatUsd(subtotal)}</span>
                </>
              )}
            </button>
          </div>
        </>
      ) : (
        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
          <span className="font-poppins text-xs text-white/45">
            Precio sujeto a consulta
          </span>
          <a
            href={buildTaggedWhatsAppUrl(
              "CONSULTA DE PRECIO",
              `Hola Licorería Rizzo, quiero consultar el precio y disponibilidad de: ${item.descripcion}`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#111115] px-3 py-1.5 font-poppins text-xs font-medium text-[#25D366] ring-1 ring-[#25D366]/30 transition-colors hover:bg-[#25D366] hover:text-white"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Consultar
          </a>
        </div>
      )}
    </div>
  );
}

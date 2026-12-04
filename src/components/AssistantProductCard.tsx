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
    <div className="rounded-xl bg-[#1a1a1f] px-3 py-2.5 ring-1 ring-white/[0.07] transition-all hover:bg-[#1e1e24] hover:ring-gold-400/30">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {item.imagenUrl && (
            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white p-1 ring-1 ring-white/10">
              <Image
                src={item.imagenUrl}
                alt={item.descripcion}
                width={36}
                height={36}
                unoptimized
                className="h-full w-full object-contain mix-blend-multiply"
              />
            </div>
          )}
          <h4 className="min-w-0 truncate font-montserrat text-[13px] font-semibold tracking-tight text-white/95">
            {formatProductTitle(item.descripcion)}
          </h4>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {canChooseBox && (
            <span className="rounded-full bg-gold-500/10 px-2 py-0.5 font-poppins text-[10px] font-medium text-gold-300/85 ring-1 ring-gold-400/20">
              x{item.cantidadCaja} u.
            </span>
          )}
          {item.productId && (
            <Link
              href={`/producto/${item.productId}`}
              title="Ver detalle en catálogo"
              aria-label={`Ver ${formatProductTitle(item.descripcion)} en catálogo`}
              className="flex h-5 w-5 items-center justify-center rounded-md bg-[#101013] text-white/45 ring-1 ring-white/[0.08] transition-colors hover:text-gold-300 hover:ring-gold-400/35"
            >
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          )}
        </div>
      </div>

      {item.hasValidPrice ? (
        <>
          <div className="mt-2">
            {canChooseBox ? (
              <div className="grid w-full grid-cols-2 gap-1 rounded-lg bg-[#101013] p-0.5 ring-1 ring-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setMode("caja")}
                  className={`rounded-md px-2 py-1 text-center font-poppins text-[11px] transition-all ${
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
                  className={`rounded-md px-2 py-1 text-center font-poppins text-[11px] transition-all ${
                    mode === "unidad"
                      ? "bg-gold-500/15 font-semibold text-gold-300 ring-1 ring-gold-400/35"
                      : "font-normal text-white/50 hover:text-white/85"
                  }`}
                >
                  Unid. {formatUsd(item.precioUnidad)}
                </button>
              </div>
            ) : (
              <span className="inline-block font-poppins text-[11px] font-semibold text-gold-300">
                Unid. {formatUsd(item.precioUnidad)}
              </span>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
            <div className="flex h-7 items-center gap-0.5 rounded-lg bg-[#101013] px-1 ring-1 ring-white/[0.07] text-white/65">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Disminuir cantidad"
                className="flex h-5 w-5 items-center justify-center rounded-md transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="min-w-[1.5rem] text-center font-montserrat text-[11px] font-semibold text-white/95">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(999, q + 1))}
                aria-label="Aumentar cantidad"
                className="flex h-5 w-5 items-center justify-center rounded-md transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAddClick}
              className={`inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 font-poppins text-[11px] font-semibold transition-all ${
                justAdded
                  ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40"
                  : "bg-[#101013] text-white/90 ring-1 ring-white/[0.08] hover:bg-[#24242b] hover:text-gold-300 hover:ring-gold-400/35"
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
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="font-poppins text-[11px] text-white/45">
            Precio sujeto a consulta
          </span>
          <a
            href={buildTaggedWhatsAppUrl(
              "CONSULTA DE PRECIO",
              `Hola Licorería Rizzo, quiero consultar el precio y disponibilidad de: ${item.descripcion}`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-white/[0.05] px-2.5 py-1 font-poppins text-[11px] font-medium text-[#25D366] ring-1 ring-[#25D366]/30 transition-colors hover:bg-[#25D366] hover:text-white"
          >
            <MessageCircle className="h-3 w-3" />
            Consultar
          </a>
        </div>
      )}
    </div>
  );
}

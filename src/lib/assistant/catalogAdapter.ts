// Adaptador que normaliza el JSON desacoplado e indexa sinónimos para búsquedas rápidas.

import rawCatalogData from "@/data/assistantCatalog.json";
import type { AssistantItem, RawAssistantCatalog } from "./types";

const SYNONYM_EXPANDERS: Array<[RegExp, string]> = [
  [/\beias\b/g, "elias"],
  [/\btamunague\b/g, "tamunangue"],
  [/\bgrose\b/g, "grouse"],
  [/\bparchit\b/g, "parchita"],
  [/\b0350\b|\b035l\b|\b350ml\b|\b0\.35l?\b/g, "0.35 media 350ml"],
  [/\b0\.70l?\b|\b0\.75l?\b|\b700ml\b|\b750ml\b/g, "0.70 0.75 botella"],
  [/\b1\.750l?\b|\b1\.75l?\b/g, "1.75 grande"],
  [/\b1l\b|\b1 l\b|\blitro\b/g, "1l litro"],
  [/\bpolar\b/g, "polar birra cerveza"],
  [/\bzulia\b/g, "zulia birra cerveza"],
  [/\bblack label\b/g, "black label etiqueta negra johnnie walker"],
  [/\bbuchanan'?s?\b/g, "buchanans bucanas"],
  [/\bsanta teresa\b/g, "santa teresa st"],
  [/\bcacique\b/g, "cacique ron"],
  [/\bcarorena\b/g, "carorena sangria"],
  [/\bmalta\b/g, "malta morena"],
];

export function normalizeAssistantText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/[^a-z0-9.\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildSearchText(descripcion: string, categoria: string): string {
  let base = normalizeAssistantText(`${descripcion} ${categoria}`);
  for (const [pattern, expansion] of SYNONYM_EXPANDERS) {
    if (pattern.test(base)) {
      base = `${base} ${expansion}`;
    }
  }
  return base.replace(/\s+/g, " ").trim();
}

function slugifyId(categoria: string, descripcion: string, index: number): string {
  const clean = normalizeAssistantText(`${categoria}-${descripcion}`)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return `${clean}-${index}`;
}

export interface LoadedAssistantCatalog {
  empresa: string;
  lista: string;
  moneda: string;
  categories: string[];
  items: AssistantItem[];
  itemsById: Map<string, AssistantItem>;
}

let cachedCatalog: LoadedAssistantCatalog | null = null;

export function getAssistantCatalog(): LoadedAssistantCatalog {
  if (cachedCatalog) return cachedCatalog;

  const raw = rawCatalogData as RawAssistantCatalog;
  const items: AssistantItem[] = [];
  const itemsById = new Map<string, AssistantItem>();
  const categories: string[] = [];

  let counter = 0;
  for (const catGroup of raw.categorias) {
    categories.push(catGroup.categoria);
    const normalizedCategory = normalizeAssistantText(catGroup.categoria);

    for (const prod of catGroup.productos) {
      counter += 1;
      const id = slugifyId(catGroup.categoria, prod.descripcion, counter);
      const normalizedText = buildSearchText(prod.descripcion, catGroup.categoria);
      const tokens = Array.from(new Set(normalizedText.split(" ").filter(Boolean)));
      const hasValidPrice = prod.precio_unidad > 0 && prod.precio_caja > 0;

      const item: AssistantItem = {
        id,
        descripcion: prod.descripcion.trim(),
        categoria: catGroup.categoria.trim(),
        precioUnidad: prod.precio_unidad,
        cantidadCaja: prod.cantidad_caja,
        precioCaja: prod.precio_caja,
        hasValidPrice,
        normalizedText,
        tokens,
        normalizedCategory,
      };

      items.push(item);
      itemsById.set(id, item);
    }
  }

  cachedCatalog = {
    empresa: raw.empresa,
    lista: raw.lista,
    moneda: raw.moneda,
    categories,
    items,
    itemsById,
  };

  return cachedCatalog;
}

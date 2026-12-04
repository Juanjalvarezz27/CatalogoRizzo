// Adaptador que normaliza el JSON desacoplado e indexa sinónimos para búsquedas rápidas.

import rawCatalogData from "@/data/assistantCatalog.json";
import { products, type Product } from "@/data/products";
import type { AssistantItem, RawAssistantCatalog } from "./types";

const SYNONYM_EXPANDERS: Array<[RegExp, string]> = [
  [/\beias\b/g, "elias"],
  [/\btamunague\b/g, "tamunangue cocuy"],
  [/\btamunangue\b/g, "tamunangue cocuy"],
  [/\bgrose\b/g, "grouse"],
  [/\bparchit\b/g, "parchita"],
  [/\b0350\b|\b035l\b|\b350ml\b|\b0\.35l?\b/g, "0.35 media 350ml"],
  [/\b0\.70l?\b|\b0\.75l?\b|\b700ml\b|\b750ml\b/g, "0.70 0.75 botella"],
  [/\b1\.750l?\b|\b1\.75l?\b/g, "1.75 grande"],
  [/\b1l\b|\b1 l\b|\blitro\b/g, "1l litro"],
  [/\bpolar\b/g, "polar polarcita birra cerveza"],
  [/\bbreeze\b/g, "breeze birra cerveza"],
  [/\bzulia\b/g, "zulia birra cerveza"],
  [/\bblack label\b/g, "black label etiqueta negra johnnie walker jhonnie jhonny wisky whiskey"],
  [/\bblack\s*&?\s*white\b/g, "black white blackwhite blanco y negro blanquinegro wisky whiskey"],
  [/\bbuchanans?\b/g, "buchanans bucanas buchanan buchana wisky whiskey"],
  [/\bold\s*parr\b/g, "old parr oldpar oldparr olpar wisky whiskey"],
  [/\bchivas\b/g, "chivas regal chiva wisky whiskey"],
  [/\bgordons?\b/g, "gordons gordon ginebra gin"],
  [/\btanqueray\b/g, "tanqueray tanquerai ginebra gin"],
  [/\bsanta teresa\b/g, "santa teresa santateresa st teresa"],
  [/\bgran reserva\b/g, "gran reserva granreserva"],
  [/\bcarta roja\b/g, "carta roja cartaroja"],
  [/\bcinco estrellas\b/g, "cinco estrellas cincoestrellas"],
  [/\bel chama\b/g, "el chama elchama"],
  [/\bcacique\b/g, "cacique ron"],
  [/\bbarrica\b/g, "barrica ron"],
  [/\bcarupano\b/g, "carupano ron"],
  [/\bcartujo\b/g, "cartujo anis"],
  [/\brumbero\b/g, "rumbero anis"],
  [/\bantioqueno\b/g, "antioqueno aguardiente guaro"],
  [/\bcalicanto\b/g, "calicanto aguardiente"],
  [/\bcarorena\b/g, "carorena sangria"],
  [/\bcaribena\b/g, "caribena sangria"],
  [/\batrevida\b/g, "atrevida sangria"],
  [/\bcocuy\b/g, "cocuy penca clarito macerado"],
  [/\babsolut\b/g, "absolut absolute vodka"],
  [/\bfinlandia\b/g, "finlandia vodka"],
  [/\bbaileys\b/g, "baileys beilis beilys bailey baylis crema"],
  [/\bamarula\b/g, "amarula crema"],
  [/\bbelmont\b/g, "belmont cigarros cigarrillos"],
  [/\blucky strike\b/g, "lucky strike cigarros cigarrillos"],
  [/\bjimador\b/g, "jimador tequila"],
  [/\bmalta\b/g, "malta morena"],
  [/\bgatorade\b/g, "gatorade energizante hidratante"],
];

export function normalizeAssistantText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`]/g, "")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/[^a-z0-9.\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildSearchText(
  descripcion: string,
  categoria: string,
  marca: string,
  tamano: string,
  envase: string
): string {
  const envaseHint = envase === "botella_retornable" ? "botella retornable" : envase;
  let base = normalizeAssistantText(`${descripcion} ${categoria} ${marca} ${tamano} ${envaseHint}`);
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

interface IndexedCatalogProduct {
  product: Product;
  normName: string;
  nameTokens: string[];
  normAll: string;
  prices: Set<number>;
}

function buildIndexedCatalogProducts(): IndexedCatalogProduct[] {
  return products.map((product) => {
    const normName = normalizeAssistantText(product.nombre);
    const normAll = normalizeAssistantText(
      `${product.nombre} ${product.presentaciones.join(" ")}`
    );
    const prices = new Set<number>();

    const addPrice = (val?: number | number[]) => {
      if (typeof val === "number" && val > 0) prices.add(Number(val.toFixed(2)));
      if (Array.isArray(val)) {
        for (const v of val) {
          if (typeof v === "number" && v > 0) prices.add(Number(v.toFixed(2)));
        }
      }
    };

    addPrice(product.precio_unidad);
    addPrice(product.precio_caja);
    for (const v of product.variantes ?? []) {
      addPrice(v.precio_unidad);
      addPrice(v.precio_caja);
    }

    return {
      product,
      normName,
      nameTokens: normName.split(" ").filter((t) => t.length > 0),
      normAll,
      prices,
    };
  });
}

function matchCatalogProduct(
  descripcion: string,
  precioUnidad: number,
  precioCaja: number,
  indexedProducts: IndexedCatalogProduct[]
): Product | undefined {
  const normDesc = normalizeAssistantText(descripcion);
  const descTokens = new Set(normDesc.split(" ").filter(Boolean));
  let best: Product | undefined;
  let bestScore = 0;

  for (const entry of indexedProducts) {
    if (entry.nameTokens.length === 0) continue;

    let matchedNameTokens = 0;
    for (const nt of entry.nameTokens) {
      if (descTokens.has(nt)) matchedNameTokens += 1;
    }

    const nameCoverage = matchedNameTokens / entry.nameTokens.length;
    if (nameCoverage < 0.75) continue;

    let score = nameCoverage * 60;
    if (normDesc.startsWith(entry.normName)) score += 25;

    const unitFixed = Number(precioUnidad.toFixed(2));
    const boxFixed = Number(precioCaja.toFixed(2));
    if (unitFixed > 0 && entry.prices.has(unitFixed)) score += 20;
    if (boxFixed > 0 && entry.prices.has(boxFixed)) score += 20;

    if (score > bestScore) {
      bestScore = score;
      best = entry.product;
    }
  }

  return bestScore >= 70 ? best : undefined;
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
  const indexedProducts = buildIndexedCatalogProducts();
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
      const normalizedText = buildSearchText(
        prod.descripcion,
        catGroup.categoria,
        prod.marca,
        prod.tamano,
        prod.envase
      );
      const tokens = Array.from(new Set(normalizedText.split(" ").filter(Boolean)));
      const hasValidPrice = prod.precio_unidad > 0 && prod.precio_caja > 0;
      const matchedProduct = matchCatalogProduct(
        prod.descripcion,
        prod.precio_unidad,
        prod.precio_caja,
        indexedProducts
      );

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
        tipoProducto: prod.tipo_producto,
        envase: prod.envase,
        tamano: prod.tamano,
        marca: prod.marca,
        esPuro: prod.es_puro,
        productId: matchedProduct?.id,
        imagenUrl: matchedProduct?.imagenUrl,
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

// Contratos de tipos para el catálogo desacoplado, cotizaciones y conversación del asistente.

export type ProductType =
  | "cerveza"
  | "bebida_ice"
  | "agua"
  | "soda"
  | "energizante"
  | "malta"
  | "ron"
  | "licor_de_ron"
  | "whisky"
  | "licor_de_whisky"
  | "licor_de_brandy"
  | "aguardiente"
  | "anis"
  | "cocuy"
  | "vino"
  | "sangria"
  | "espumante"
  | "vodka"
  | "ginebra"
  | "tequila"
  | "licor_de_agave"
  | "crema"
  | "licor_dulce"
  | "mezclador"
  | "cigarro"
  | "chocolate"
  | "cafe"
  | "condimento"
  | "caramelo"
  | "otro";

export type ProductEnvase =
  | "lata"
  | "botella"
  | "botella_retornable"
  | "cajetilla"
  | "empaque"
  | "otro";

export interface RawAssistantProduct {
  descripcion: string;
  precio_unidad: number;
  cantidad_caja: number;
  precio_caja: number;
  tipo_producto: ProductType;
  envase: ProductEnvase;
  tamano: string;
  marca: string;
  es_puro: boolean;
}

export interface RawAssistantCategory {
  categoria: string;
  productos: RawAssistantProduct[];
}

export interface RawAssistantCatalog {
  empresa: string;
  rif: string;
  instagram: string;
  lista: string;
  moneda: string;
  categorias: RawAssistantCategory[];
}

export interface AssistantItem {
  id: string;
  descripcion: string;
  categoria: string;
  precioUnidad: number;
  cantidadCaja: number;
  precioCaja: number;
  hasValidPrice: boolean;
  normalizedText: string;
  tokens: string[];
  normalizedCategory: string;
  tipoProducto: ProductType;
  envase: ProductEnvase;
  tamano: string;
  marca: string;
  esPuro: boolean;
  productId?: number;
  imagenUrl?: string;
}

export type SaleMode = "caja" | "unidad";
export type DeliveryMethod = "tienda" | "delivery";

export interface QuotePreferences {
  deliveryMethod?: DeliveryMethod;
  paymentMethod?: string;
}

export interface ConversationContext {
  lastProducts: AssistantItem[];
  lastCategory?: string;
  lastCategoryOffset?: number;
  lastMode?: SaleMode;
}

export interface SuggestedProductAction {
  item: AssistantItem;
  defaultMode: SaleMode;
  defaultQuantity: number;
}

export interface QuoteLineItem {
  itemId: string;
  descripcion: string;
  categoria: string;
  mode: SaleMode;
  quantity: number;
  cantidadCaja: number;
  unitPrice: number;
  subtotal: number;
}

export interface QuoteSummary {
  lines: QuoteLineItem[];
  totalItemsCount: number;
  totalUsd: number;
  whatsappUrl: string;
}

export interface QuickChip {
  label: string;
  query: string;
}

export interface ChatMessage {
  id: string;
  sender: "bot" | "user";
  text: string;
  timestamp: number;
  products?: SuggestedProductAction[];
  quoteSummary?: QuoteSummary;
  directAction?: { label: string; url: string };
  inlineOptions?: QuickChip[];
  chips?: QuickChip[];
}

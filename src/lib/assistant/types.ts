// Contratos de tipos para el catálogo desacoplado, cotizaciones y conversación del asistente.

export interface RawAssistantProduct {
  descripcion: string;
  precio_unidad: number;
  cantidad_caja: number;
  precio_caja: number;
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

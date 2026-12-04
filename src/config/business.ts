// Configuración comercial centralizada del negocio y reglas del asistente virtual.

export const BUSINESS_CONFIG = {
  name: "Licorería Rizzo",
  whatsappNumber: "584166713911",
  displayPhone: "0416-6713911",
  instagram: "@licoreriarizzo",
  email: "licoreriarizzo@gmail.com",
  defaultWhatsAppGreeting: "Hola, me interesa hacer un pedido al mayor.",
} as const;

export const ASSISTANT_BUSINESS_RULES = {
  wholesalePolicy:
    "Precios expresados en USD referenciales por unidad y por caja cerrada según la presentación de cada producto.",
  exchangeNote:
    "Precios referenciales en USD. Pagos en Bs. calculados a tasa oficial BCV del día.",
} as const;

export function buildDirectWhatsAppUrl(message: string): string {
  return `https://wa.me/${BUSINESS_CONFIG.whatsappNumber}?text=${encodeURIComponent(
    message
  )}`;
}

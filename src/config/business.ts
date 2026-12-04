// Configuración comercial centralizada del negocio y reglas del asistente virtual.

export const BUSINESS_CONFIG = {
  name: "Licorería Rizzo",
  whatsappNumber: "584166713911",
  displayPhone: "0416-6713911",
  instagram: "@licoreriarizzo",
  instagramUrl: "https://instagram.com/licoreriarizzo",
  email: "licoreriarizzo@gmail.com",
  city: "Trujillo",
  address: "9H97+2RM, Trujillo 3150, Trujillo",
  hours: "9:00 a.m. a 6:30 p.m.",
  deliverySummary: "Despacho directo en tienda y servicio delivery en Trujillo.",
  paymentMethods: ["Efectivo", "Transferencia", "Divisas", "Pago Móvil", "Cashea"],
  defaultWhatsAppGreeting: "Hola, me interesa consultar precios y hacer un pedido al mayor.",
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

export function buildTaggedWhatsAppUrl(
  tag: "PEDIDO WEB" | "CONSULTA DE PRECIO" | "DISPONIBILIDAD" | "ATENCION",
  body: string
): string {
  return buildDirectWhatsAppUrl(
    `*[${tag} — ${BUSINESS_CONFIG.name.toUpperCase()}]*\n\n${body}`
  );
}

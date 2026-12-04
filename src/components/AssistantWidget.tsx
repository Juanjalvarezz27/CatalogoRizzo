"use client";

import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import { ExternalLink, RotateCcw, ArrowUp, ShoppingBag, X } from "lucide-react";
import { createWelcomeMessage, processAssistantMessage } from "@/lib/assistant/engine";
import { buildQuoteSummary, formatProductTitle, formatUsd, type CartDraftItem } from "@/lib/assistant/quoteEngine";
import type {
  AssistantItem,
  ChatMessage,
  ConversationContext,
  QuickChip,
  QuotePreferences,
  SaleMode,
} from "@/lib/assistant/types";
import { BUSINESS_CONFIG } from "@/config/business";
import AssistantProductCard from "./AssistantProductCard";
import AssistantQuoteCard from "./AssistantQuoteCard";

const STORAGE_MESSAGES_KEY = "rizzo_assistant_messages_v1";
const STORAGE_CART_KEY = "rizzo_assistant_cart_v1";
const STORAGE_CONTEXT_KEY = "rizzo_assistant_context_v1";
const STORAGE_PREFS_KEY = "rizzo_assistant_prefs_v1";
const emptySubscribe = () => () => {};

function readStoredContext(): ConversationContext {
  try {
    const saved = sessionStorage.getItem(STORAGE_CONTEXT_KEY);
    if (!saved) return { lastProducts: [] };
    const parsed = JSON.parse(saved) as ConversationContext;
    return parsed && Array.isArray(parsed.lastProducts) ? parsed : { lastProducts: [] };
  } catch {
    return { lastProducts: [] };
  }
}

function readStoredPrefs(): QuotePreferences {
  try {
    const saved = sessionStorage.getItem(STORAGE_PREFS_KEY);
    if (!saved) {
      return { deliveryMethod: "tienda", paymentMethod: BUSINESS_CONFIG.paymentMethods[0] };
    }
    return JSON.parse(saved) as QuotePreferences;
  } catch {
    return { deliveryMethod: "tienda", paymentMethod: BUSINESS_CONFIG.paymentMethods[0] };
  }
}

function readStoredCart(): CartDraftItem[] {
  try {
    const saved = sessionStorage.getItem(STORAGE_CART_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved) as CartDraftItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readStoredMessages(hasItems: boolean): ChatMessage[] {
  try {
    const saved = sessionStorage.getItem(STORAGE_MESSAGES_KEY);
    if (!saved) return [createWelcomeMessage(hasItems)];
    const parsed = JSON.parse(saved) as ChatMessage[];
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : [createWelcomeMessage(hasItems)];
  } catch {
    return [createWelcomeMessage(hasItems)];
  }
}

interface AssistantWidgetProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}

function AssistantParamTrigger({ onAutoOpen }: { onAutoOpen: () => void }) {
  const searchParams = useSearchParams();
  const hasTriggeredRef = useRef(false);

  useEffect(() => {
    if (hasTriggeredRef.current) return;
    if (searchParams.get("asistente") === "1") {
      hasTriggeredRef.current = true;
      onAutoOpen();
    }
  }, [searchParams, onAutoOpen]);

  return null;
}

function renderFormattedLine(line: string, lineIdx: number) {
  const tokens = line.split(/(\*[^*]+\*|_[^_]+_)/g);
  return (
    <span key={lineIdx} className="block min-h-[1rem]">
      {tokens.map((token, idx) => {
        if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
          return (
            <strong key={idx} className="font-semibold text-white">
              {token.slice(1, -1)}
            </strong>
          );
        }
        if (token.startsWith("_") && token.endsWith("_") && token.length > 2) {
          return (
            <em key={idx} className="italic text-white/75">
              {token.slice(1, -1)}
            </em>
          );
        }
        return <span key={idx}>{token}</span>;
      })}
    </span>
  );
}

export default function AssistantWidget({
  isOpen,
  onOpen,
  onClose,
}: AssistantWidgetProps) {
  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);

  return (
    <>
      <Suspense fallback={null}>
        <AssistantParamTrigger onAutoOpen={onOpen} />
      </Suspense>
      {isClient && <AssistantPanel isOpen={isOpen} onClose={onClose} />}
    </>
  );
}

function AssistantPanel({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [cart, setCart] = useState<CartDraftItem[]>(readStoredCart);
  const [context, setContext] = useState<ConversationContext>(readStoredContext);
  const [quotePrefs, setQuotePrefs] = useState<QuotePreferences>(readStoredPrefs);
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    readStoredMessages(readStoredCart().length > 0)
  );
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_MESSAGES_KEY, JSON.stringify(messages.slice(-30)));
      sessionStorage.setItem(STORAGE_CART_KEY, JSON.stringify(cart));
      sessionStorage.setItem(STORAGE_CONTEXT_KEY, JSON.stringify(context));
      sessionStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(quotePrefs));
    } catch {
      // Ignora límite de cuota de sessionStorage.
    }
  }, [messages, cart, context, quotePrefs]);

  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping, isOpen]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, []);

  const liveSummary = useMemo(() => buildQuoteSummary(cart, quotePrefs), [cart, quotePrefs]);

  const activeChips: QuickChip[] = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].sender === "bot" && messages[i].chips?.length) {
        return messages[i].chips!;
      }
    }
    return createWelcomeMessage(cart.length > 0).chips ?? [];
  }, [messages, cart.length]);

  const computeTypingDelay = (msg: ChatMessage): number => {
    if (msg.products && msg.products.length > 0) return 550;
    if (msg.quoteSummary) return 480;
    if (msg.inlineOptions && msg.inlineOptions.length > 0) return 420;
    return Math.min(600, Math.max(320, 280 + Math.round(msg.text.length * 1.1)));
  };

  const sendQuery = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || isTyping) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: "user",
      text: clean,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsTyping(true);

    const result = processAssistantMessage(clean, cart, context);
    if (result.botMessage.quoteSummary) {
      result.botMessage.quoteSummary = buildQuoteSummary(result.updatedCart, quotePrefs);
    }
    const delayMs = computeTypingDelay(result.botMessage);

    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      setCart(result.updatedCart);
      setContext(result.updatedContext);
      setMessages((prev) => [...prev, result.botMessage]);
      setIsTyping(false);
    }, delayMs);
  };

  const handleAddProduct = (item: AssistantItem, mode: SaleMode, quantity: number) => {
    const effectiveMode: SaleMode = item.cantidadCaja <= 1 ? "unidad" : mode;
    const nextCart = cart.map((entry) => ({ ...entry }));
    const existing = nextCart.find(
      (entry) => entry.itemId === item.id && entry.mode === effectiveMode
    );

    if (existing) {
      existing.quantity += quantity;
    } else {
      nextCart.push({ itemId: item.id, mode: effectiveMode, quantity });
    }

    setCart(nextCart);
    const updatedSummary = buildQuoteSummary(nextCart, quotePrefs);
    const modeLabel =
      effectiveMode === "caja" ? `caja (x${item.cantidadCaja})` : "unidad";

    const confirmMsg: ChatMessage = {
      id: `bot-add-${Date.now()}`,
      sender: "bot",
      timestamp: Date.now(),
      text: `Agregué *${quantity} x ${formatProductTitle(item.descripcion)}* (${modeLabel}). Tu total actual es *${formatUsd(
        updatedSummary.totalUsd
      )}*.`,
      quoteSummary: updatedSummary,
      chips: [
        { label: "Seguir viendo categorías", query: "Ver categorías" },
        { label: "Ver resumen y enviar", query: "Ver resumen de mi pedido" },
        { label: "Horarios y pagos", query: "Horarios y pagos" },
        { label: "Vaciar pedido", query: "Vaciar pedido" },
      ],
    };

    setIsTyping(true);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      setMessages((prev) => [...prev, confirmMsg]);
      setIsTyping(false);
    }, 520);
  };

  const handleRemoveCartLine = (itemId: string, mode: SaleMode) => {
    const nextCart = cart.filter(
      (entry) => !(entry.itemId === itemId && entry.mode === mode)
    );
    setCart(nextCart);

    if (nextCart.length === 0) {
      setMessages((prev) => [
        ...prev,
        {
          id: `bot-empty-${Date.now()}`,
          sender: "bot",
          timestamp: Date.now(),
          text: "Se quitó el producto y tu cotización quedó vacía. ¿Deseas buscar otro?",
          chips: createWelcomeMessage(false).chips,
        },
      ]);
      return;
    }

    const updatedSummary = buildQuoteSummary(nextCart, quotePrefs);
    setMessages((prev) => [
      ...prev,
      {
        id: `bot-upd-${Date.now()}`,
        sender: "bot",
        timestamp: Date.now(),
        text: `Cotización actualizada. Nuevo total: *${formatUsd(updatedSummary.totalUsd)}*.`,
        quoteSummary: updatedSummary,
      },
    ]);
  };

  const handleResetChat = () => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    setIsTyping(false);
    setCart([]);
    setContext({ lastProducts: [] });
    setMessages([createWelcomeMessage(false)]);
    try {
      sessionStorage.removeItem(STORAGE_MESSAGES_KEY);
      sessionStorage.removeItem(STORAGE_CART_KEY);
      sessionStorage.removeItem(STORAGE_CONTEXT_KEY);
    } catch {
      // Ignora error en modo privado.
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-end sm:pointer-events-none sm:p-6">
          {/* Fondo atenuado solo en móvil */}
          <div
            onClick={onClose}
            className="fixed inset-0 bg-black/75 backdrop-blur-xs sm:hidden"
            aria-hidden="true"
          />

          <section
            aria-label="Asistente Virtual Licorería Rizzo"
            className="glass-night pointer-events-auto relative z-10 flex h-[88dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-[#0c0c0e]/95 ring-1 ring-white/10 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.9)] sm:h-[640px] sm:max-h-[85dvh] sm:w-[416px] sm:rounded-[28px]"
          >
            {/* Línea de acento dorado sutil superior */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold-400/45 to-transparent" />

            {/* ── Cabecera del Asistente ── */}
            <header className="flex items-center justify-between border-b border-white/[0.07] bg-[#121215]/90 px-4 py-3.5">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <Image
                    src="/Logo.jpg"
                    alt="Licorería Rizzo"
                    width={40}
                    height={40}
                    className="h-10 w-10 rounded-full object-cover ring-1 ring-gold-400/45 shadow-md shadow-black/50"
                  />
                  <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#121215]" />
                </div>
                <div>
                  <h2 className="font-montserrat text-sm font-bold tracking-tight text-white">
                    Asistente <span className="text-gradient-gold">Rizzo</span>
                  </h2>
                  <p
                    className={`font-poppins text-[10px] font-medium tracking-[0.14em] uppercase transition-colors ${
                      isTyping ? "animate-pulse text-gold-300" : "text-white/45"
                    }`}
                  >
                    {isTyping ? "Escribiendo..." : "Cotizador al mayor"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleResetChat}
                  title="Reiniciar conversación"
                  aria-label="Reiniciar conversación"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/[0.06] hover:text-gold-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  title="Cerrar asistente"
                  aria-label="Cerrar asistente"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            {/* ── Barra de cotización activa ── */}
            {liveSummary.lines.length > 0 && (
              <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#16161a] px-4 py-2">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="h-3.5 w-3.5 text-gold-400" />
                  <span className="font-poppins text-xs text-white/75">
                    <strong className="font-semibold text-white">{liveSummary.totalItemsCount}</strong>{" "}
                    {liveSummary.totalItemsCount === 1 ? "ítem" : "ítems"} ·{" "}
                    <strong className="font-montserrat font-bold text-gold-400">
                      {formatUsd(liveSummary.totalUsd)}
                    </strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => sendQuery("Ver resumen de mi pedido")}
                  className="rounded-full bg-gold-500/15 px-3 py-1 font-poppins text-[11px] font-semibold text-gold-300 ring-1 ring-gold-400/35 transition-all hover:bg-gold-400 hover:text-night-950"
                >
                  Ver / Enviar
                </button>
              </div>
            )}

            {/* ── Hilo de mensajes ── */}
            <div className="relative flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`animate-fade-in-up flex flex-col ${
                    msg.sender === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 font-poppins text-[13px] leading-relaxed ${
                      msg.sender === "user"
                        ? "rounded-br-xs bg-gradient-to-br from-gold-300 to-gold-500 font-medium text-night-950 shadow-[0_6px_18px_-6px_rgba(212,175,55,0.4)]"
                        : "rounded-bl-xs bg-[#18181c] text-white/85 ring-1 ring-white/[0.07]"
                    }`}
                  >
                    {msg.text.split("\n").map((line, idx) => renderFormattedLine(line, idx))}
                  </div>

                  {msg.inlineOptions && msg.inlineOptions.length > 0 && (
                    <div className="mt-2 flex max-w-[94%] flex-wrap gap-1.5">
                      {msg.inlineOptions.map((option) => (
                        <button
                          key={option.label}
                          type="button"
                          disabled={isTyping}
                          onClick={() => sendQuery(option.query)}
                          className="rounded-full bg-white/[0.04] px-3 py-1.5 font-poppins text-[11px] font-medium text-white/80 ring-1 ring-white/10 transition-all hover:bg-gold-400/15 hover:text-gold-300 hover:ring-gold-400/35 disabled:opacity-50"
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {msg.products && msg.products.length > 0 && (
                    <div className="mt-3 flex w-full flex-col gap-3">
                      {msg.products.map((suggestion) => (
                        <AssistantProductCard
                          key={suggestion.item.id}
                          item={suggestion.item}
                          defaultMode={suggestion.defaultMode}
                          defaultQuantity={suggestion.defaultQuantity}
                          onAdd={handleAddProduct}
                        />
                      ))}
                    </div>
                  )}

                  {msg.quoteSummary && msg.quoteSummary.lines.length > 0 && (
                    <div className="mt-2.5 w-full">
                      <AssistantQuoteCard
                        summary={msg.quoteSummary}
                        preferences={quotePrefs}
                        onPreferencesChange={setQuotePrefs}
                        onRemoveLine={handleRemoveCartLine}
                      />
                    </div>
                  )}

                  {msg.directAction && (
                    <a
                      href={msg.directAction.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2.5 inline-flex items-center gap-2 rounded-xl bg-[#18181c] px-3.5 py-2 font-montserrat text-xs font-semibold text-white/95 ring-1 ring-white/10 transition-all hover:bg-[#222228] hover:ring-gold-400/40"
                    >
                      <span>{msg.directAction.label}</span>
                      <ExternalLink className="h-3.5 w-3.5 text-[#25D366]" />
                    </a>
                  )}
                </div>
              ))}

              {isTyping && (
                <div className="animate-fade-in-up flex items-start">
                  <div className="flex items-center gap-2 rounded-2xl rounded-bl-xs bg-[#18181c] px-3.5 py-2.5 ring-1 ring-white/[0.07]">
                    <div className="flex items-center gap-1">
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gold-400/80 [animation-delay:-0.3s]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gold-400/80 [animation-delay:-0.15s]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gold-400/80" />
                    </div>
                    <span className="font-poppins text-[11px] text-white/45">
                      Escribiendo...
                    </span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* ── Chips de preguntas rápidas + Barra de entrada ── */}
            <div className="border-t border-white/[0.07] bg-[#101013] px-3.5 pb-3.5 pt-2.5">
              {activeChips.length > 0 && (
                <div className="scrollbar-hide mb-2.5 flex gap-1.5 overflow-x-auto">
                  {activeChips.slice(0, 5).map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      disabled={isTyping}
                      onClick={() => sendQuery(chip.query)}
                      className="shrink-0 rounded-full bg-white/[0.04] px-3 py-1 font-poppins text-[11px] font-medium text-white/70 ring-1 ring-white/[0.09] transition-all hover:bg-gold-400/15 hover:text-gold-300 hover:ring-gold-400/35 disabled:opacity-50"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendQuery(input);
                }}
                className="flex items-center gap-2 rounded-2xl bg-[#18181c] p-1.5 pl-3.5 ring-1 ring-white/10 transition-all focus-within:ring-gold-400/45"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Pregunta por un precio, producto u horario..."
                  enterKeyHint="send"
                  maxLength={300}
                  className="flex-1 bg-transparent py-1.5 font-poppins text-base text-white placeholder:text-white/35 focus:outline-none sm:text-[13px]"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || isTyping}
                  aria-label="Enviar mensaje"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gold-400 text-night-950 shadow-[0_0_12px_rgba(212,175,55,0.25)] transition-all hover:bg-gold-300 disabled:cursor-not-allowed disabled:bg-white/[0.06] disabled:text-white/25 disabled:shadow-none"
                >
                  <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
                </button>
              </form>
            </div>
      </section>
    </div>
  );
}

"use client";

import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import { ExternalLink, RotateCcw, Send, ShoppingBag, Sparkles, X } from "lucide-react";
import { createWelcomeMessage, processAssistantMessage } from "@/lib/assistant/engine";
import { buildQuoteSummary, formatUsd, type CartDraftItem } from "@/lib/assistant/quoteEngine";
import type { AssistantItem, ChatMessage, QuickChip, SaleMode } from "@/lib/assistant/types";
import AssistantProductCard from "./AssistantProductCard";
import AssistantQuoteCard from "./AssistantQuoteCard";

const STORAGE_MESSAGES_KEY = "rizzo_assistant_messages_v1";
const STORAGE_CART_KEY = "rizzo_assistant_cart_v1";
const emptySubscribe = () => () => {};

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
    } catch {
      // Ignora límite de cuota de sessionStorage.
    }
  }, [messages, cart]);

  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping, isOpen]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, []);

  const liveSummary = useMemo(() => buildQuoteSummary(cart), [cart]);

  const activeChips: QuickChip[] = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].sender === "bot" && messages[i].chips?.length) {
        return messages[i].chips!;
      }
    }
    return createWelcomeMessage(cart.length > 0).chips ?? [];
  }, [messages, cart.length]);

  const computeTypingDelay = (msg: ChatMessage): number => {
    if (msg.products && msg.products.length > 0) return 1100;
    if (msg.quoteSummary) return 950;
    if (msg.inlineOptions && msg.inlineOptions.length > 0) return 850;
    return Math.min(1050, Math.max(700, 580 + Math.round(msg.text.length * 2.2)));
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

    const result = processAssistantMessage(clean, cart);
    const delayMs = computeTypingDelay(result.botMessage);

    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      setCart(result.updatedCart);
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
    const updatedSummary = buildQuoteSummary(nextCart);
    const modeLabel =
      effectiveMode === "caja" ? `caja (x${item.cantidadCaja})` : "unidad";

    const confirmMsg: ChatMessage = {
      id: `bot-add-${Date.now()}`,
      sender: "bot",
      timestamp: Date.now(),
      text: `Agregué *${quantity} x ${item.descripcion}* (${modeLabel}). Tu total actual es *${formatUsd(
        updatedSummary.totalUsd
      )}*.`,
      quoteSummary: updatedSummary,
      chips: [
        { label: "Seguir viendo categorías", query: "Ver categorías" },
        { label: "Ver resumen y enviar", query: "Ver resumen de mi pedido" },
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

    const updatedSummary = buildQuoteSummary(nextCart);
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
    setMessages([createWelcomeMessage(false)]);
    try {
      sessionStorage.removeItem(STORAGE_MESSAGES_KEY);
      sessionStorage.removeItem(STORAGE_CART_KEY);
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
            className="fixed inset-0 bg-black/70 sm:hidden"
            aria-hidden="true"
          />

          <section
            aria-label="Asistente Virtual Licorería Rizzo"
            className="pointer-events-auto relative z-10 flex h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-night-950 ring-1 ring-gold-400/30 shadow-2xl sm:h-[620px] sm:max-h-[85dvh] sm:w-[410px] sm:rounded-3xl"
          >
            {/* ── Cabecera del Asistente ── */}
            <header className="flex items-center justify-between border-b border-white/10 bg-night-900 px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <Image
                    src="/Logo.jpg"
                    alt="Licorería Rizzo"
                    width={40}
                    height={40}
                    className="h-10 w-10 rounded-full object-cover ring-2 ring-gold-400/60"
                  />
                  <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-night-900" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-montserrat text-sm font-bold text-white">
                      Asistente Rizzo
                    </h2>
                    <Sparkles className="h-3.5 w-3.5 text-gold-400" />
                  </div>
                  <p
                    className={`font-poppins text-[11px] transition-colors ${
                      isTyping ? "animate-pulse text-gold-300" : "text-emerald-400"
                    }`}
                  >
                    {isTyping ? "Escribiendo..." : "En línea • Cotizador al instante"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleResetChat}
                  title="Reiniciar conversación"
                  aria-label="Reiniciar conversación"
                  className="rounded-xl p-2 text-white/60 transition-colors hover:bg-white/10 hover:text-gold-400"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  title="Cerrar asistente"
                  aria-label="Cerrar asistente"
                  className="rounded-xl p-2 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </header>

            {/* ── Barra de cotización activa ── */}
            {liveSummary.lines.length > 0 && (
              <div className="flex items-center justify-between border-b border-gold-400/20 bg-gold-500/10 px-4 py-2">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="h-4 w-4 text-gold-400" />
                  <span className="font-poppins text-xs text-white/90">
                    <strong className="text-gold-300">{liveSummary.totalItemsCount}</strong>{" "}
                    {liveSummary.totalItemsCount === 1 ? "ítem" : "ítems"} •{" "}
                    <strong className="font-montserrat text-gold-400">
                      {formatUsd(liveSummary.totalUsd)}
                    </strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => sendQuery("Ver resumen de mi pedido")}
                  className="rounded-lg bg-gold-400 px-2.5 py-1 font-poppins text-[11px] font-bold text-night-950 transition-colors hover:bg-gold-300"
                >
                  Ver / Enviar
                </button>
              </div>
            )}

            {/* ── Hilo de mensajes ── */}
            <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-4">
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
                        ? "rounded-br-sm bg-gold-400 font-medium text-night-950"
                        : "rounded-bl-sm bg-night-800 text-white/90 ring-1 ring-white/10"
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
                          className="rounded-xl bg-night-900 px-2.5 py-1.5 font-poppins text-[11px] font-medium text-gold-300 ring-1 ring-gold-400/25 transition-colors hover:bg-gold-400 hover:text-night-950 disabled:opacity-50"
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {msg.products && msg.products.length > 0 && (
                    <div className="mt-2 grid w-full max-w-[94%] gap-2">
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
                    <div className="mt-2 w-full max-w-[94%]">
                      <AssistantQuoteCard
                        summary={msg.quoteSummary}
                        onRemoveLine={handleRemoveCartLine}
                      />
                    </div>
                  )}

                  {msg.directAction && (
                    <a
                      href={msg.directAction.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-2 rounded-xl bg-[#25D366] px-4 py-2 font-montserrat text-xs font-bold text-white shadow-md transition-colors hover:bg-[#20bd5a]"
                    >
                      <span>{msg.directAction.label}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              ))}

              {isTyping && (
                <div className="animate-fade-in-up flex items-start">
                  <div className="flex items-center gap-2 rounded-2xl rounded-bl-sm bg-night-800 px-3.5 py-2.5 ring-1 ring-gold-400/20">
                    <div className="flex items-center gap-1">
                      <span className="h-2 w-2 animate-bounce rounded-full bg-gold-400 [animation-delay:-0.3s]" />
                      <span className="h-2 w-2 animate-bounce rounded-full bg-gold-400 [animation-delay:-0.15s]" />
                      <span className="h-2 w-2 animate-bounce rounded-full bg-gold-400" />
                    </div>
                    <span className="font-poppins text-[11px] text-white/55">
                      Escribiendo...
                    </span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* ── Chips de preguntas rápidas ── */}
            {activeChips.length > 0 && (
              <div className="border-t border-white/5 bg-night-950 px-3 py-2">
                <div className="scrollbar-hide flex gap-2 overflow-x-auto">
                  {activeChips.slice(0, 4).map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      disabled={isTyping}
                      onClick={() => sendQuery(chip.query)}
                      className="shrink-0 rounded-full bg-night-800 px-3 py-1.5 font-poppins text-[11px] font-medium text-gold-300 ring-1 ring-gold-400/30 transition-colors hover:bg-gold-400/15 hover:text-gold-200 disabled:opacity-50"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* ── Barra de entrada ── */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendQuery(input);
              }}
              className="flex items-center gap-2 border-t border-white/10 bg-night-900 px-3 py-2.5"
            >
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Escribe un producto o pedido..."
                enterKeyHint="send"
                maxLength={300}
                className="flex-1 rounded-xl bg-night-950 px-3.5 py-2.5 font-poppins text-base text-white placeholder:text-white/40 ring-1 ring-white/10 focus:outline-none focus:ring-gold-400/60 sm:text-sm"
              />
              <button
                type="submit"
                disabled={!input.trim() || isTyping}
                aria-label="Enviar mensaje"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold-400 text-night-950 transition-all hover:bg-gold-300 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
      </section>
    </div>
  );
}

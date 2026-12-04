"use client";

import { useState, useCallback, useEffect } from "react";
import { Bot } from "lucide-react";
import AssistantWidget from "./AssistantWidget";
import FloatingWhatsApp from "./FloatingWhatsApp";

export default function FloatingActions() {
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [showLauncher, setShowLauncher] = useState(false);

  // Muestra el botón del asistente tras un breve retardo consistente con FloatingWhatsApp.
  useEffect(() => {
    const timer = setTimeout(() => setShowLauncher(true), 800);
    return () => clearTimeout(timer);
  }, []);

  const handleOpen = useCallback(() => setIsAssistantOpen(true), []);
  const handleClose = useCallback(() => setIsAssistantOpen(false), []);

  return (
    <>
      {!isAssistantOpen && (
        <>
          {showLauncher && (
            <button
              type="button"
              onClick={handleOpen}
              aria-label="Abrir asistente virtual de ventas"
              className="fixed bottom-24 right-6 z-[999] flex animate-fade-in-up items-center gap-2 rounded-full bg-night-900 px-3.5 py-3 text-gold-400 shadow-lg shadow-black/50 ring-1 ring-gold-400/50 transition-transform duration-300 hover:-translate-y-1 hover:bg-night-800 hover:ring-gold-400 sm:bottom-26 sm:right-8"
            >
              <Bot className="h-6 w-6 shrink-0" />
              <span className="hidden font-montserrat text-xs font-bold tracking-wide text-white sm:inline">
                Cotizar
              </span>
            </button>
          )}
          <FloatingWhatsApp />
        </>
      )}

      <AssistantWidget
        isOpen={isAssistantOpen}
        onOpen={handleOpen}
        onClose={handleClose}
      />
    </>
  );
}

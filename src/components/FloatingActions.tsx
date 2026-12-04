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
              title="Asistente Rizzo"
              aria-label="Abrir asistente virtual de ventas"
              className="fixed bottom-24 right-6 z-[999] flex h-14 w-14 animate-fade-in-up items-center justify-center rounded-full bg-[#18181b] text-gold-400 shadow-[0_10px_28px_-4px_rgba(0,0,0,0.9)] ring-1 ring-gold-400/50 transition-all duration-300 hover:-translate-y-1.5 hover:scale-105 hover:bg-[#222227] hover:text-gold-300 hover:ring-gold-400 focus:outline-none sm:bottom-26 sm:right-8"
            >
              <Bot className="h-6 w-6 shrink-0" strokeWidth={2} />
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

"use client";

import { useCallback, useRef, useState } from "react";

const SPEECH_LANG = "es-419";

// Reconocimiento de voz nativo del navegador (Web Speech API), modo
// push-to-talk — mismo patrón que Crysis. El TTS siempre pasa por el
// servidor (app/api/speak) para no exponer la key de ElevenLabs.
//
// Simplificado respecto al hook de Crysis: sin micLevel/audioLevel ni
// máquina de estados — acá solo hace falta transcribir y hablar, la
// animación reactiva queda para cuando exista el Núcleo (Paso 17-18).
export function useVoice() {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const recognitionRef = useRef<any>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const startListening = useCallback((onResult: (text: string) => void) => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      console.error("Web Speech API no disponible en este navegador.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = SPEECH_LANG;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (e: any) => {
      const text = e.results[0][0].transcript;
      onResult(text);
    };
    recognition.onerror = (e: any) => {
      console.error("Error de reconocimiento de voz:", e.error);
      setIsListening(false);
    };
    recognition.onend = () => setIsListening(false);

    recognitionRef.current = recognition;
    recognition.start();
  }, []);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
  }, []);

  const speak = useCallback(async (text: string) => {
    const res = await fetch("/api/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) return;
    const buffer = await res.arrayBuffer();

    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContext();
    }
    const audioCtx = audioCtxRef.current;
    const audioBuffer = await audioCtx.decodeAudioData(buffer.slice(0));
    const source = audioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(audioCtx.destination);

    setIsSpeaking(true);
    source.start();
    source.onended = () => setIsSpeaking(false);
  }, []);

  return { startListening, stopListening, speak, isListening, isSpeaking };
}

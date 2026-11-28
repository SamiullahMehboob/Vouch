"use client";

import { useState, useEffect, useCallback, useRef } from "react";

export type SpeechState = "idle" | "playing" | "paused" | "error";

export interface SpeechOptions {
  onStateChange?: (state: SpeechState, errorMsg?: string | null) => void;
}

export function useSpeech(options?: SpeechOptions) {
  const [state, setState] = useState<SpeechState>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const chunkQueue = useRef<string[]>([]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }

    const synth = window.speechSynthesis;
    let pollInterval: NodeJS.Timeout;

    const loadVoices = () => {
      if (typeof synth.getVoices !== "function") return;
      const v = synth.getVoices();
      if (v.length > 0) {
        setVoices(v);
        clearInterval(pollInterval);
      }
    };

    loadVoices();
    synth.addEventListener?.("voiceschanged", loadVoices);
    
    // Fallback polling for browsers where voiceschanged fails
    pollInterval = setInterval(loadVoices, 500);

    return () => {
      synth.removeEventListener?.("voiceschanged", loadVoices);
      clearInterval(pollInterval);
    };
  }, []);

  const updateState = useCallback(
    (newState: SpeechState, error: string | null = null) => {
      setState(newState);
      setErrorMsg(error);
      if (options?.onStateChange) {
        options.onStateChange(newState, error);
      }
    },
    [options]
  );

  const stop = useCallback(() => {
    if (typeof window === "undefined") return;
    window.speechSynthesis.cancel();
    chunkQueue.current = [];
    utteranceRef.current = null;
    updateState("idle");
  }, [updateState]);

  const speakNextChunk = useCallback(
    (lang: "en" | "ur") => {
      if (chunkQueue.current.length === 0) {
        updateState("idle");
        return;
      }

      const chunk = chunkQueue.current.shift()!;
      const utter = new SpeechSynthesisUtterance(chunk);
      utteranceRef.current = utter;

      utter.lang = lang === "ur" ? "ur-PK" : "en-US";
      
      const matchedVoice = voices.find(
        (v) => v.lang.startsWith(lang === "ur" ? "ur" : "en")
      );
      if (matchedVoice) {
        utter.voice = matchedVoice;
      }

      utter.onend = () => {
        if (chunkQueue.current.length > 0) {
          speakNextChunk(lang);
        } else {
          updateState("idle");
        }
      };

      utter.onerror = (e) => {
        if (e.error === "canceled" || e.error === "interrupted") return;
        updateState("error", `Speech failed: \${e.error}`);
        stop();
      };

      utter.onpause = () => updateState("paused");
      utter.onresume = () => updateState("playing");
      utter.onstart = () => updateState("playing");

      window.speechSynthesis.speak(utter);
    },
    [voices, updateState, stop]
  );

  const chunkText = (text: string): string[] => {
    // Basic sentence splitting for chunking
    return text.match(/[^.!?]+[.!?]+/g) || [text];
  };

  const speak = useCallback(
    (text: string, lang: "en" | "ur") => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        updateState("error", "Speech synthesis not supported.");
        return;
      }
      
      stop();
      if (!text.trim()) return;

      const chunks = chunkText(text).map(c => c.trim()).filter(Boolean);
      chunkQueue.current = chunks;
      speakNextChunk(lang);
    },
    [speakNextChunk, stop, updateState]
  );

  const pause = useCallback(() => {
    if (typeof window === "undefined") return;
    window.speechSynthesis.pause();
    updateState("paused");
  }, [updateState]);

  const resume = useCallback(() => {
    if (typeof window === "undefined") return;
    window.speechSynthesis.resume();
    updateState("playing");
  }, [updateState]);

  return { state, errorMsg, speak, pause, resume, stop };
}

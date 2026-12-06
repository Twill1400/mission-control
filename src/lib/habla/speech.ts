"use client";
// Browser speech: text-to-speech via speechSynthesis, speech-to-text via Web Speech recognition.
// Only one utterance stream plays at a time — every speak() cancels whatever was playing.
import { useEffect, useState, useSyncExternalStore } from "react";

export interface SpeechChunk {
  text: string;
  lang: string;
  voiceURI: string | null;
}

export interface SpeakerState {
  status: "idle" | "starting" | "speaking" | "paused";
  messageId: string | null;
  error: string | null;
}

let state: SpeakerState = { status: "idle", messageId: null, error: null };
const listeners = new Set<() => void>();
let generation = 0;
let lastRequest: { messageId: string; chunks: SpeechChunk[]; rate: number } | null = null;
// Hold references: Chrome drops `end` events for utterances that get garbage-collected.
let liveUtterances: SpeechSynthesisUtterance[] = [];
let monitor: ReturnType<typeof setInterval> | null = null;

/** Fallback for engines that never fire `end`: if the synth has gone quiet, we're idle. */
function startMonitor(gen: number) {
  if (monitor) clearInterval(monitor);
  let quietTicks = 0;
  monitor = setInterval(() => {
    const synth = window.speechSynthesis;
    if (gen !== generation || state.status === "idle") {
      clearInterval(monitor!);
      monitor = null;
      return;
    }
    if (state.status === "paused") return;
    quietTicks = !synth.speaking && !synth.pending ? quietTicks + 1 : 0;
    if (quietTicks >= 3) {
      set({ status: "idle", messageId: null });
      liveUtterances = [];
    }
  }, 400);
}

function set(patch: Partial<SpeakerState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function ttsSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function splitSentences(text: string): string[] {
  // Chrome stops long utterances after ~15 s, so speak sentence by sentence.
  const parts = text.match(/[^.!?¡¿…]*[¡¿]?[^.!?…]*[.!?…]+["»”)]*|[^.!?…]+$/g) ?? [text];
  return parts.map((p) => p.trim()).filter(Boolean);
}

function findVoice(lang: string, voiceURI: string | null): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  if (voiceURI) {
    const v = voices.find((x) => x.voiceURI === voiceURI);
    if (v) return v;
  }
  const base = lang.split("-")[0];
  const ranked = voices
    .filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith(base))
    .sort((a, b) => voiceScore(b, lang) - voiceScore(a, lang));
  return ranked[0] ?? null;
}

// macOS ships these voices in many languages under the same name. Chrome can play the
// wrong language's version (e.g. Spanish text in the Chinese "Eddy"), so never auto-pick them.
const MULTILINGUAL_NOVELTY = /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Albert|Fred|Junior|Kathy|Ralph)\b/;

export function isRiskyVoice(v: SpeechSynthesisVoice) {
  return MULTILINGUAL_NOVELTY.test(v.name);
}

function voiceScore(v: SpeechSynthesisVoice, lang: string) {
  return (
    (isRiskyVoice(v) ? -10 : 0) +
    (v.lang.replace("_", "-").toLowerCase() === lang.toLowerCase() ? 2 : 0) +
    (v.localService ? 1 : 0)
  );
}

/** Voices for a language, best first (used by Settings). */
export function rankVoices(voices: SpeechSynthesisVoice[], lang: string) {
  const base = lang.split("-")[0];
  return voices
    .filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith(base))
    .sort((a, b) => voiceScore(b, lang) - voiceScore(a, lang));
}

export const speaker = {
  speak(messageId: string, chunks: SpeechChunk[], rate: number) {
    lastRequest = { messageId, chunks, rate };
    if (!ttsSupported()) {
      set({ status: "idle", messageId, error: "This browser can't play speech. The text is still shown." });
      return;
    }
    const synth = window.speechSynthesis;
    const gen = ++generation;
    synth.cancel();
    const pieces = chunks.flatMap((c) => splitSentences(c.text).map((text) => ({ ...c, text })));
    if (!pieces.length) {
      set({ status: "idle", messageId: null, error: null });
      return;
    }
    set({ status: "starting", messageId, error: null });
    // Small delay: Chrome sometimes drops an utterance queued right after cancel().
    // Voices can load late, so allow up to ~1 s for them before deciding none exist.
    const waitForVoices = (tries: number) => {
      if (gen !== generation) return;
      if (synth.getVoices().length === 0) {
        if (tries > 0) return void setTimeout(() => waitForVoices(tries - 1), 250);
        set({ status: "idle", messageId, error: "This browser has no speech voices, so audio can't play. The text is still here — try Chrome or Safari on your Mac for audio." });
        return;
      }
      play();
    };
    const play = () => {
      if (!pieces.some((p) => findVoice(p.lang, p.voiceURI))) {
        set({ status: "idle", messageId, error: "No voice for this language is installed. Add one in macOS Settings → Accessibility → Spoken Content. The text is still here." });
        return;
      }
      let started = false;
      liveUtterances = [];
      pieces.forEach((p, i) => {
        const u = new SpeechSynthesisUtterance(p.text);
        u.lang = p.lang;
        const v = findVoice(p.lang, p.voiceURI);
        if (v) u.voice = v;
        u.rate = rate;
        u.onstart = () => {
          started = true;
          if (gen === generation && state.status !== "paused") set({ status: "speaking" });
        };
        u.onend = () => {
          if (gen !== generation || i !== pieces.length - 1) return;
          if (!started) {
            // Ended without ever starting: nothing was actually heard.
            set({ status: "idle", messageId, error: "Audio didn't play — no speech voice seems to be available. The text is still here; retry or pick a voice in Settings." });
          } else {
            set({ status: "idle", messageId: null });
          }
        };
        u.onerror = (e) => {
          if (gen !== generation || e.error === "interrupted" || e.error === "canceled") return;
          generation++;
          synth.cancel();
          set({
            status: "idle",
            messageId,
            error: `Audio playback failed (${e.error}). The text is still here — you can retry the audio.`,
          });
        };
        liveUtterances.push(u);
        synth.speak(u);
      });
      setTimeout(() => startMonitor(gen), 1500);
      // Watchdog: if nothing starts, report it instead of silently failing.
      setTimeout(() => {
        if (gen === generation && state.status === "starting" && !synth.speaking) {
          generation++;
          synth.cancel();
          set({
            status: "idle",
            messageId,
            error: "Audio didn't start. Check your volume or pick another voice in Settings, then retry.",
          });
        }
      }, 4000);
    };
    setTimeout(() => waitForVoices(4), 60);
  },
  pause() {
    if (!ttsSupported()) return;
    if (state.status === "speaking" || state.status === "starting") {
      window.speechSynthesis.pause();
      set({ status: "paused" });
    }
  },
  resume() {
    if (!ttsSupported()) return;
    if (state.status === "paused") {
      window.speechSynthesis.resume();
      set({ status: "speaking" });
    }
  },
  stop() {
    if (!ttsSupported()) return;
    generation++;
    window.speechSynthesis.cancel();
    set({ status: "idle", messageId: null });
  },
  retry() {
    if (lastRequest) this.speak(lastRequest.messageId, lastRequest.chunks, lastRequest.rate);
  },
  clearError() {
    set({ error: null });
  },
  get state() {
    return state;
  },
};

export function useSpeaker(): SpeakerState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

export function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!ttsSupported()) return;
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);
  return voices;
}

// ---------- Speech recognition ----------

interface RecognitionAlternative {
  transcript: string;
  confidence: number;
}
interface RecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: RecognitionAlternative;
}
interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [index: number]: RecognitionResult };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onspeechstart: (() => void) | null;
}

function recognitionCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function sttSupported() {
  return recognitionCtor() !== null;
}

export interface ListenHandlers {
  onInterim: (text: string) => void;
  onFinal: (text: string, confidence: number | null) => void;
  onError: (message: string) => void;
  onEnd: () => void;
  /** First sign of speech — used to interrupt coach audio. */
  onSpeech?: () => void;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access is blocked. Allow it in your browser's site settings, or keep typing.",
  "service-not-allowed": "Speech recognition isn't allowed in this browser. You can keep typing.",
  "no-speech": "I didn't hear anything. Try again, or type your answer.",
  "audio-capture": "No microphone was found. Check your input device, or type instead.",
  network: "The speech recognition service couldn't be reached. Your conversation is safe — retry or type.",
  "language-not-supported": "Speech recognition doesn't support this language in this browser.",
};

let active: Recognition | null = null;

export const listener = {
  start(lang: string, h: ListenHandlers, silenceMs = 2200) {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      h.onError("Speech recognition isn't available in this browser. Try Chrome or Safari, or type instead.");
      h.onEnd();
      return;
    }
    listener.abort();
    const rec = new Ctor();
    active = rec;
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    const finals: { text: string; confidence: number }[] = [];
    let silence: ReturnType<typeof setTimeout> | null = null;
    let errored = false;
    let heard = false;

    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finals.push({ text: r[0].transcript, confidence: r[0].confidence });
        else interim += r[0].transcript;
      }
      const text = [...finals.map((f) => f.text), interim].join(" ").replace(/\s+/g, " ").trim();
      if (text && !heard) {
        heard = true;
        h.onSpeech?.();
      }
      h.onInterim(text);
      if (silence) clearTimeout(silence);
      silence = setTimeout(() => rec.stop(), silenceMs);
    };
    rec.onerror = (e) => {
      if (e.error === "aborted") return;
      errored = true;
      h.onError(ERRORS[e.error] ?? `Speech recognition error (${e.error}). You can retry or type.`);
    };
    rec.onend = () => {
      if (silence) clearTimeout(silence);
      if (active === rec) active = null;
      if (!errored) {
        const text = finals.map((f) => f.text).join(" ").replace(/\s+/g, " ").trim();
        // Some engines report 0 when they have no confidence score; treat that as unknown.
        const scores = finals.map((f) => f.confidence).filter((c) => c > 0);
        const confidence = scores.length ? Math.min(...scores) : null;
        h.onFinal(text, confidence);
      }
      h.onEnd();
    };
    try {
      rec.start();
    } catch {
      h.onError("Couldn't start the microphone. Retry, or type instead.");
      h.onEnd();
    }
  },
  /** Stop listening and submit what was heard. */
  stop() {
    active?.stop();
  },
  /** Stop listening and discard. */
  abort() {
    if (active) {
      const a = active;
      active = null;
      a.onend = null;
      a.onresult = null;
      a.onerror = null;
      a.abort();
    }
  },
};

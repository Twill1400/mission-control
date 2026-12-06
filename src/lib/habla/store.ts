"use client";
// Local persistence: everything lives in this browser's localStorage on your Mac.
import { useSyncExternalStore } from "react";
import type { AppData, Mistake, Profile, Session, Settings } from "./types";

const KEY = "habla:v1";

export const DEFAULT_SETTINGS: Settings = {
  targetLanguage: "Spanish",
  speechLang: "es-MX",
  selfLevel: "A2",
  nativeLanguage: "English",
  nativeSpeechLang: "en-US",
  goal: "Talk to clients confidently within 6 months",
  interests: ["Work", "travel", "computers", "music"],
  dailyMinutes: 12,
  remindersEnabled: false,
  reminderTime: "07:30",
  correctionTiming: "after-message",
  maxCorrections: 2,
  autoPlay: true,
  muted: false,
  speechRate: 0.95,
  voiceURI: null,
  nativeVoiceURI: null,
  alwaysConfirmVoice: false,
  handsFree: false,
  theme: "system",
};

const DEFAULT_PROFILE: Profile = {
  why: null,
  whereFirst: null,
  difficulties: null,
  onboarded: false,
  coachLevel: null,
  levelHistory: [],
};

function defaults(): AppData {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    profile: { ...DEFAULT_PROFILE },
    sessions: [],
    current: null,
    mistakes: [],
    lastReminderDate: null,
  };
}

let data: AppData | null = null;
let saveError: string | null = null;
const listeners = new Set<() => void>();

function load(): AppData {
  if (data) return data;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppData;
      data = {
        ...defaults(),
        ...parsed,
        settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
        profile: { ...DEFAULT_PROFILE, ...parsed.profile },
      };
      return data;
    }
  } catch {
    // fall through to defaults
  }
  data = defaults();
  return data;
}

function persist() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(data));
    saveError = null;
  } catch (e) {
    saveError = e instanceof Error ? e.message : "Storage unavailable";
  }
}

export function getData(): AppData {
  return load();
}

export function getSaveError() {
  return saveError;
}

export function update(fn: (d: AppData) => AppData | void) {
  const current = load();
  const draft = structuredClone(current);
  const result = fn(draft);
  data = result ?? draft;
  persist();
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      data = null;
      l();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

/** Returns null during server render / before hydration. */
export function useAppData(): AppData | null {
  return useSyncExternalStore(subscribe, load, () => null);
}

export function updateSettings(patch: Partial<Settings>) {
  update((d) => {
    d.settings = { ...d.settings, ...patch };
  });
}

export function updateSession(fn: (s: Session) => void) {
  update((d) => {
    if (d.current) fn(d.current);
  });
}

export function updateMistake(id: string, patch: Partial<Mistake>) {
  update((d) => {
    d.mistakes = d.mistakes.map((m) => (m.id === id ? { ...m, ...patch } : m));
  });
}

export function deleteMistake(id: string) {
  update((d) => {
    d.mistakes = d.mistakes.filter((m) => m.id !== id);
  });
}

export function deleteSession(id: string) {
  update((d) => {
    d.sessions = d.sessions.filter((s) => s.id !== id);
  });
}

/** Removes conversation text but keeps summaries' timing so weekly stats stay honest. */
export function deleteAllTranscripts() {
  update((d) => {
    d.sessions = d.sessions.map((s) => ({ ...s, messages: [] }));
    d.current = null; // an in-progress lesson is all transcript, so it goes too
  });
}

/** Removes everything except settings. */
export function deleteAllLearningData() {
  update((d) => ({ ...defaults(), settings: d.settings }));
}

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function localDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number);
  return localDate(new Date(y, m - 1, d + days));
}

"use client";
import Link from "next/link";
import { useState } from "react";
import { isRiskyVoice, rankVoices, speaker, useVoices } from "@/lib/habla/speech";
import { deleteAllLearningData, DEFAULT_SETTINGS, update, updateSettings, useAppData } from "@/lib/habla/store";
import { CEFR_LEVELS, type CEFR, type Settings } from "@/lib/habla/types";
import { Banner, Button, Card, PlayIcon } from "../_components/ui";

const SPANISH_VARIANTS = [
  ["es-MX", "Spanish (Mexico)"],
  ["es-US", "Spanish (United States)"],
  ["es-ES", "Spanish (Spain)"],
  ["es-CO", "Spanish (Colombia)"],
  ["es-AR", "Spanish (Argentina)"],
] as const;

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      {hint && <span className="block text-xs text-muted">{hint}</span>}
      <div className="mt-1">{children}</div>
    </label>
  );
}

const input = "w-full rounded-lg border border-border bg-bg px-3 py-2";

function icsFor(st: Settings) {
  const [h, m] = st.reminderTime.split(":");
  const d = new Date();
  const date = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Habla//EN",
    "BEGIN:VEVENT",
    `UID:habla-daily-${date}@localhost`,
    `DTSTAMP:${date}T000000Z`,
    `DTSTART:${date}T${h}${m}00`,
    `DURATION:PT${st.dailyMinutes}M`,
    "RRULE:FREQ=DAILY",
    `SUMMARY:${st.targetLanguage} conversation (${st.dailyMinutes} min)`,
    "DESCRIPTION:Open Habla: http://localhost:3000/habla?start=1",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Spanish practice",
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

export default function SettingsPage() {
  const data = useAppData()!;
  const st = data.settings;
  const voices = useVoices();
  const [notice, setNotice] = useState<string | null>(null);
  const targetVoices = rankVoices(voices, st.speechLang);
  const nativeVoices = rankVoices(voices, st.nativeSpeechLang);

  async function toggleReminders(on: boolean) {
    setNotice(null);
    if (!on) return updateSettings({ remindersEnabled: false });
    if (typeof Notification === "undefined") {
      setNotice("This browser doesn't support notifications. You can add a calendar reminder instead.");
      return;
    }
    const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (perm !== "granted") {
      setNotice("Notifications are blocked for this site. Allow them in browser settings, or use the calendar reminder.");
      return;
    }
    updateSettings({ remindersEnabled: true });
  }

  function downloadIcs() {
    const blob = new Blob([icsFor(st)], { type: "text/calendar" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "habla-daily-practice.ics";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="space-y-6 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      <Card>
        <h2 className="mb-4 font-semibold">Learning</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Target language" hint="The coach is tuned for Spanish.">
            <input className={input} value={st.targetLanguage} onChange={(e) => updateSettings({ targetLanguage: e.target.value })} />
          </Field>
          <Field label="Variety for voice & speech recognition">
            <select className={input} value={st.speechLang} onChange={(e) => updateSettings({ speechLang: e.target.value, voiceURI: null })}>
              {SPANISH_VARIANTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <Field label="Your level (self-reported)" hint="Kept separate from the coach's estimate.">
            <select className={input} value={st.selfLevel} onChange={(e) => updateSettings({ selfLevel: e.target.value as CEFR })}>
              {CEFR_LEVELS.map((l) => <option key={l}>{l}</option>)}
            </select>
          </Field>
          <div>
            <span className="text-sm font-medium">Coach&apos;s estimate</span>
            <span className="block text-xs text-muted">Provisional; updated by the coach from evidence.</span>
            <p className="mt-2 text-lg font-semibold">
              {data.profile.coachLevel ? `${data.profile.coachLevel.level} (${data.profile.coachLevel.confidence} confidence)` : "Not estimated yet"}
            </p>
          </div>
          <Field label="Native language">
            <input className={input} value={st.nativeLanguage} onChange={(e) => updateSettings({ nativeLanguage: e.target.value })} />
          </Field>
          <Field label="Daily practice (minutes)">
            <input type="number" min={5} max={60} className={input} value={st.dailyMinutes}
              onChange={(e) => updateSettings({ dailyMinutes: Math.max(5, Math.min(60, Number(e.target.value) || 12)) })} />
          </Field>
          <Field label="Goal">
            <input className={input} value={st.goal} onChange={(e) => updateSettings({ goal: e.target.value })} />
          </Field>
          <Field label="Interests" hint="Comma separated">
            <input className={input} defaultValue={st.interests.join(", ")}
              onBlur={(e) => updateSettings({ interests: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
          </Field>
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 font-semibold">Corrections</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="When to show corrections">
            <select className={input} value={st.correctionTiming} onChange={(e) => updateSettings({ correctionTiming: e.target.value as Settings["correctionTiming"] })}>
              <option value="after-message">After I finish each message</option>
              <option value="end-of-session">Only in the end-of-session summary</option>
            </select>
          </Field>
          <Field label="Maximum corrections per turn">
            <select className={input} value={st.maxCorrections} onChange={(e) => updateSettings({ maxCorrections: Number(e.target.value) })}>
              {[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 font-semibold">Audio &amp; voice</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={st.autoPlay} onChange={(e) => updateSettings({ autoPlay: e.target.checked })} />
            Play coach replies automatically
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={st.muted} onChange={(e) => updateSettings({ muted: e.target.checked })} />
            Mute all audio (text is always shown)
          </label>
          <Field label={`Speech speed: ${st.speechRate.toFixed(2)}×`}>
            <input type="range" min={0.5} max={1.5} step={0.05} value={st.speechRate} className="w-full accent-[var(--accent)]"
              onChange={(e) => updateSettings({ speechRate: Number(e.target.value) })} />
          </Field>
          <div />
          <Field label="Spanish voice" hint="“on this Mac” voices run locally; “online” voices send the text to the browser vendor.">
            <div className="flex gap-2">
              <select className={input} value={st.voiceURI ?? ""} onChange={(e) => updateSettings({ voiceURI: e.target.value || null })}>
                <option value="">Automatic (prefers on-device)</option>
                {targetVoices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>{v.name} · {v.lang} · {v.localService ? "on this Mac" : "online"}{isRiskyVoice(v) ? " · may speak in the wrong language" : ""}</option>
                ))}
              </select>
              <Button aria-label="Test Spanish voice" onClick={() => speaker.speak("voice-test", [{ text: "Hola, ¿qué tal tu día?", lang: st.speechLang, voiceURI: st.voiceURI }], st.speechRate)}>
                <PlayIcon />
              </Button>
            </div>
          </Field>
          <Field label="English voice (for explanations)">
            <div className="flex gap-2">
              <select className={input} value={st.nativeVoiceURI ?? ""} onChange={(e) => updateSettings({ nativeVoiceURI: e.target.value || null })}>
                <option value="">Automatic (prefers on-device)</option>
                {nativeVoices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>{v.name} · {v.lang} · {v.localService ? "on this Mac" : "online"}{isRiskyVoice(v) ? " · may speak in the wrong language" : ""}</option>
                ))}
              </select>
              <Button aria-label="Test English voice" onClick={() => speaker.speak("voice-test", [{ text: "Use estar for how you feel right now.", lang: st.nativeSpeechLang, voiceURI: st.nativeVoiceURI }], st.speechRate)}>
                <PlayIcon />
              </Button>
            </div>
          </Field>
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={st.alwaysConfirmVoice} onChange={(e) => updateSettings({ alwaysConfirmVoice: e.target.checked })} />
            <span>Always let me check voice transcripts before sending <span className="block text-xs text-muted">Uncertain transcripts are always confirmed.</span></span>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={st.handsFree} onChange={(e) => updateSettings({ handsFree: e.target.checked })} />
            <span>
              Hands-free: listen while the coach speaks, so speaking interrupts it
              <span className="block text-xs text-muted">Use headphones — without them the mic may hear the coach and stop it.</span>
            </span>
          </label>
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 font-semibold">Reminder</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={st.remindersEnabled} onChange={(e) => void toggleReminders(e.target.checked)} />
            Daily reminder notification
          </label>
          <Field label="Time (local)">
            <input type="time" className={input} value={st.reminderTime} onChange={(e) => updateSettings({ reminderTime: e.target.value })} />
          </Field>
        </div>
        <p className="mt-3 text-sm text-muted">
          Notifications appear only while Habla is open in a tab or installed window. For a reminder that always fires, add a repeating calendar event:
        </p>
        <Button className="mt-2" size="sm" onClick={downloadIcs}>Download calendar reminder (.ics)</Button>
        {notice && <div className="mt-3"><Banner tone="warn">{notice}</Banner></div>}
      </Card>

      <Card>
        <h2 className="mb-4 font-semibold">Appearance</h2>
        <div className="flex gap-2" role="group" aria-label="Theme">
          {(["system", "light", "dark"] as const).map((t) => (
            <Button key={t} size="sm" variant={st.theme === t ? "primary" : "secondary"} aria-pressed={st.theme === t} onClick={() => updateSettings({ theme: t })}>
              {t[0].toUpperCase() + t.slice(1)}
            </Button>
          ))}
        </div>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">Your data</h2>
        <p className="text-sm text-muted">
          Stored only in this browser on this computer. See <Link href="/habla/privacy" className="underline">Privacy</Link>{" "}for what is sent where.
          You can delete individual mistakes and transcripts on the History page.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" onClick={() => update((d) => { d.settings = { ...DEFAULT_SETTINGS }; })}>
            Reset settings to defaults
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              if (confirm("Delete ALL learning data — transcripts, mistakes, progress, profile and level estimates? Settings are kept. This can't be undone.")) {
                speaker.stop();
                deleteAllLearningData();
                setNotice(null);
              }
            }}
          >
            Delete all learning data
          </Button>
        </div>
      </Card>
    </div>
  );
}

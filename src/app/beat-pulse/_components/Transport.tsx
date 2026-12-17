"use client";
// Playback toolbar for the song. Drives the hidden <audio> element, so the
// element's own play / pause / ended handlers (audio graph, recording) still fire.
import { useEffect, useRef, useState } from "react";
import { Icon } from "./ui";

type Props = {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  hasSong: boolean;
  recording: boolean;
  onLevel: (v: number) => void;
  /** Shown before the volume, such as the song picker. */
  extra?: React.ReactNode;
};

const LEVEL_KEY = "beatPulse.ui.level.v1";

export function clock(s: number) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, "0")}`;
}

export default function Transport({ audioRef, hasSong, recording, onLevel, extra }: Props) {
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [level, setLevel] = useState(() => {
    const v = Number(typeof localStorage !== "undefined" ? localStorage.getItem(LEVEL_KEY) : null);
    return Number.isFinite(v) && v > 0 && v <= 1 ? v : 0.8;
  });
  const [muted, setMuted] = useState(false);
  const lastLevel = useRef(level);

  // Keep the engine's speaker level in step with the control.
  useEffect(() => {
    onLevel(muted ? 0 : level);
  }, [level, muted, onLevel]);

  // Follow the audio element.
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      if (t - last > 66) {
        last = t;
        setTime(a.currentTime);
      }
      raf = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      setPlaying(true);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    const onStop = () => {
      setPlaying(false);
      cancelAnimationFrame(raf);
      setTime(a.currentTime);
    };
    const onMeta = () => {
      setDur(Number.isFinite(a.duration) ? a.duration : 0);
      setTime(a.currentTime);
    };
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onStop);
    a.addEventListener("ended", onStop);
    a.addEventListener("seeked", onMeta);
    a.addEventListener("loadedmetadata", onMeta);
    a.addEventListener("durationchange", onMeta);
    a.addEventListener("emptied", onMeta);
    return () => {
      cancelAnimationFrame(raf);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onStop);
      a.removeEventListener("ended", onStop);
      a.removeEventListener("seeked", onMeta);
      a.removeEventListener("loadedmetadata", onMeta);
      a.removeEventListener("durationchange", onMeta);
      a.removeEventListener("emptied", onMeta);
    };
  }, [audioRef]);

  function toggle() {
    const a = audioRef.current;
    if (!a || !hasSong) return;
    if (a.paused) void a.play().catch(() => {});
    else a.pause();
  }
  function toStart() {
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = 0;
    setTime(0);
  }
  function seek(v: number) {
    const a = audioRef.current;
    if (!a || !dur) return;
    a.currentTime = v;
    setTime(v);
  }
  function changeLevel(v: number) {
    setLevel(v);
    setMuted(v === 0);
    if (v > 0) lastLevel.current = v;
    try {
      localStorage.setItem(LEVEL_KEY, String(v || lastLevel.current));
    } catch {
      // not saved
    }
  }

  const pct = dur ? (time / dur) * 100 : 0;
  const shown = muted ? 0 : level;

  return (
    <div className="flex h-11 shrink-0 items-center gap-1.5 px-2.5">
      <button
        type="button"
        className="bp-btn bp-btn-ghost bp-icon-btn"
        onClick={toStart}
        disabled={!hasSong || recording}
        aria-label="Go to start"
        data-tip="Go to start"
        data-tip-pos="top"
      >
        <Icon name="toStart" size={14} />
      </button>
      <button
        type="button"
        className="bp-btn bp-icon-btn"
        onClick={toggle}
        disabled={!hasSong}
        aria-label={playing ? "Pause" : "Play"}
        data-tip={playing ? "Pause (Space)" : "Play (Space)"}
        data-tip-pos="top"
      >
        <Icon name={playing ? "pause" : "play"} size={13} />
      </button>
      <div className="bp-num ml-1 w-[96px] shrink-0 text-[11.5px] text-[var(--bp-text-2)]" aria-label="Song position">
        <span className="text-[var(--bp-text)]">{clock(time)}</span> / {clock(dur)}
      </div>
      <input
        type="range"
        className="bp-range min-w-[60px] flex-1"
        aria-label="Seek"
        min={0}
        max={dur || 1}
        step={0.01}
        value={Math.min(time, dur || 1)}
        disabled={!hasSong || !dur || recording}
        onChange={(e) => seek(+e.target.value)}
        style={{ "--p": `${pct}%` } as React.CSSProperties}
      />
      {extra && <span className="ml-1 flex min-w-0 items-center gap-1 max-sm:hidden">{extra}</span>}
      <button
        type="button"
        className="bp-btn bp-btn-ghost bp-icon-btn ml-1"
        onClick={() => {
          if (muted) {
            setMuted(false);
            if (level === 0) setLevel(lastLevel.current || 0.8);
          } else setMuted(true);
        }}
        aria-label={muted ? "Unmute" : "Mute"}
        aria-pressed={muted}
        data-tip={muted ? "Unmute" : "Mute speakers (recordings keep their sound)"}
        data-tip-pos="top"
        data-tip-align="end"
      >
        <Icon name={muted || level === 0 ? "mute" : "volume"} size={14} />
      </button>
      <input
        type="range"
        className="bp-range w-[84px] shrink-0"
        aria-label="Speaker volume"
        min={0}
        max={1}
        step={0.01}
        value={shown}
        onChange={(e) => changeLevel(+e.target.value)}
        style={{ "--p": `${shown * 100}%` } as React.CSSProperties}
      />
    </div>
  );
}

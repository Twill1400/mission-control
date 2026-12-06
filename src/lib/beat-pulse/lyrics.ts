// Timed lyric lines in LRC form: "[m:ss.cc] words". Shared by the page and the API.
export type LyricLine = { t: number | null; text: string };

const TIMED = /^\s*\[(\d+):(\d{1,2}(?:\.\d+)?)\]\s*(.*)$/;

export function parseLrc(text: string): LyricLine[] {
  return String(text || "")
    .split("\n")
    .map((l) => {
      const m = TIMED.exec(l);
      return m ? { t: Number(m[1]) * 60 + Number(m[2]), text: m[3].trim() } : { t: null, text: l.trim() };
    })
    // LRC header tags like [by:whisper.cpp] are not lyrics.
    .filter((l) => !(l.t == null && /^\[[a-z]+:.*\]$/i.test(l.text)));
}

function fmt(t: number) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? "0" : ""}${s.toFixed(2)}`;
}

export function stringifyLrc(lines: LyricLine[]) {
  return lines.map((l) => (l.t == null ? l.text : `[${fmt(l.t)}] ${l.text}`)).join("\n");
}

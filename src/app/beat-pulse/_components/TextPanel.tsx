"use client";
// Lyric caption controls: ready-made text styles, fonts (including your own
// font files), colour, outline, shadow, background box, layout and entrance.
// Only the captions change; looks and effects never touch them.
import { useEffect, useRef, useState } from "react";
import { LIBRARY_EVENT } from "@/lib/beat-pulse/library-sync";
import type { LyricPos } from "@/lib/beat-pulse/engine";
import {
  DEFAULT_LYRIC_STYLE,
  FONT_KIND_LABEL,
  LYRIC_FONTS,
  LYRIC_LIMITS,
  TEXT_STYLES,
  applyCase,
  isUserFont,
  nearestWeight,
  sameLyricStyle,
  userFontFamily,
  type FontKind,
  type LyricAnim,
  type LyricStyle,
} from "@/lib/beat-pulse/lyric-style";
import { cleanName, copyName, loadTextPresets, saveTextPresets, type TextPreset } from "@/lib/beat-pulse/presets";
import { ColorField, Hint, Icon, Param, Row, Section, Segmented, Switch } from "./ui";
import { FONT_ACCEPT, addUserFont, type UserFont } from "./user-fonts";

type Props = {
  style: LyricStyle;
  patch: (p: Partial<LyricStyle>) => void;
  showLyrics: boolean;
  onShowLyrics: (v: boolean) => void;
  pos: LyricPos;
  onPos: (v: LyricPos) => void;
  size: number;
  onSize: (v: number) => void;
  sizeDefault: number;
  userFonts: UserFont[];
  onUserFontAdded: (f: UserFont) => void;
  onUserFontRemove: (f: UserFont) => void;
  /** Replays the entrance on the preview. */
  onPreview: () => void;
};

type NumKey = keyof typeof LYRIC_LIMITS;

const WEIGHT_NAME: Record<number, string> = {
  100: "Thin",
  200: "Extra light",
  300: "Light",
  400: "Regular",
  500: "Medium",
  600: "Semibold",
  700: "Bold",
  800: "Extra bold",
  900: "Black",
};
const ANIMS: [LyricAnim, string, string][] = [
  ["none", "None", "The line just appears"],
  ["fade", "Fade", "Fades in"],
  ["pop", "Pop", "Springs up from small"],
  ["rise", "Rise", "Floats up as it fades in"],
  ["slide", "Slide", "Slides in from the left"],
  ["words", "Word by word", "Each word comes in after the last"],
  ["type", "Typewriter", "Typed out letter by letter"],
];
const KINDS: FontKind[] = ["sans", "display", "serif", "script", "mono"];

/** CSS font-family for previews in the interface. */
export function cssFamily(id: string) {
  if (isUserFont(id)) return `"${userFontFamily(id)}", system-ui, sans-serif`;
  const f = LYRIC_FONTS.find((x) => x.id === id);
  if (!f) return "system-ui, sans-serif";
  return f.family ?? `var(${f.cssVar}), system-ui, sans-serif`;
}

export default function TextPanel(props: Props) {
  const { style, patch, userFonts } = props;
  const [presets, setPresets] = useState<TextPreset[]>(loadTextPresets);
  useEffect(() => {
    const reload = () => setPresets(loadTextPresets());
    window.addEventListener(LIBRARY_EVENT, reload);
    return () => window.removeEventListener(LIBRARY_EVENT, reload);
  }, []);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const [fontMsg, setFontMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const font = LYRIC_FONTS.find((f) => f.id === style.font);
  const userFont = userFonts.find((f) => f.id === style.font);
  const missingUserFont = isUserFont(style.font) && !userFont;
  const weights = font?.weights ?? [100, 200, 300, 400, 500, 600, 700, 800, 900];

  function store(list: TextPreset[]) {
    setPresets(list);
    saveTextPresets(list);
  }
  const taken = (n: string) => presets.some((p) => p.name.toLowerCase() === n.toLowerCase());
  function save() {
    const n = cleanName(name);
    if (!n) return setMsg("Type a name for this text style first.");
    const replaced = presets.some((p) => p.name === n);
    store([...presets.filter((p) => p.name !== n), { name: n, style }]);
    setName("");
    setMsg(replaced ? `Updated “${n}”.` : `Saved “${n}”.`);
  }

  function pickFont(id: string) {
    const f = LYRIC_FONTS.find((x) => x.id === id);
    patch({ font: id, weight: f ? nearestWeight(f, style.weight) : style.weight });
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setAdding(true);
    setFontMsg(null);
    try {
      const f = await addUserFont(file);
      props.onUserFontAdded(f);
      patch({ font: f.id });
      setFontMsg({ text: `Added “${f.name}”. It's backed up on this Mac.` });
    } catch (e) {
      setFontMsg({ text: e instanceof Error ? e.message : "That font couldn't be added.", error: true });
    } finally {
      setAdding(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const slider = (k: NumKey, label: string, unit = "", tip?: string, step = 1, fmt?: (v: number) => string) => {
    const [min, max] = LYRIC_LIMITS[k];
    return (
      <Param
        key={k}
        label={label}
        value={style[k]}
        min={min}
        max={max}
        step={step}
        unit={unit}
        tip={tip}
        def={DEFAULT_LYRIC_STYLE[k]}
        format={fmt}
        onChange={(v) => patch({ [k]: v } as Partial<LyricStyle>)}
      />
    );
  };
  const offIfZero = (v: number) => (v ? String(v) : "Off");

  const fontButton = (id: string, label: string, extra?: React.ReactNode) => {
    const on = style.font === id;
    return (
      <li key={id} className="group flex items-center gap-1">
        <button
          type="button"
          role="option"
          aria-selected={on}
          onClick={() => pickFont(id)}
          className={`flex h-[30px] min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[var(--bp-r)] border-0 px-2 text-left transition-colors ${
            on ? "bg-[var(--bp-accent-soft)] text-[var(--bp-strong)]" : "bg-transparent text-[var(--bp-text)] hover:bg-[var(--bp-hover)]"
          }`}
        >
          <span className="min-w-0 flex-1 truncate text-[15px] leading-none" style={{ fontFamily: cssFamily(id) }}>
            {label}
          </span>
          {on && <Icon name="check" size={12} className="shrink-0 text-[var(--bp-accent)]" />}
        </button>
        {extra}
      </li>
    );
  };

  return (
    <>
      <div className="flex items-center justify-between border-b border-[var(--bp-border)] px-3 py-2.5">
        <span className="bp-label-caps">Lyric captions</span>
        <span className="flex items-center gap-2 text-[var(--bp-text-2)]">
          Show on video
          <Switch checked={props.showLyrics} onChange={props.onShowLyrics} label="Show lyrics on video" />
        </span>
      </div>

      <Section id="text-styles" title="Text styles">
        <div className="grid grid-cols-2 gap-1" role="group" aria-label="Ready-made text styles">
          {TEXT_STYLES.map((t) => {
            const on = sameLyricStyle(t.style, style);
            return (
              <button
                key={t.name}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  patch(t.style);
                  setMsg("");
                }}
                data-tip={t.description}
                className="bp-btn h-9 justify-center overflow-hidden px-1.5"
              >
                <span
                  className="truncate text-[14px] leading-none"
                  style={{
                    fontFamily: cssFamily(t.style.font),
                    fontWeight: t.style.weight,
                    fontStyle: t.style.italic ? "italic" : undefined,
                    color: t.style.gradient ? t.style.color2 : t.style.color === "#1A1A1A" ? undefined : t.style.color,
                    letterSpacing: `${t.style.letterSpacing / 100}em`,
                  }}
                >
                  {applyCase(t.name, t.style.textCase)}
                </span>
              </button>
            );
          })}
        </div>
        <Hint>A style sets the font, colours and entrance. Position and size stay as they are.</Hint>
      </Section>

      <Section id="text-font" title="Font">
        <div className="bp-scroll max-h-[232px] overflow-y-auto rounded-[var(--bp-r)] border border-[var(--bp-border)] bg-[var(--bp-field)] p-1">
          <ul className="m-0 flex list-none flex-col gap-px p-0" role="listbox" aria-label="Font">
            {userFonts.length > 0 && (
              <li className="bp-label-caps px-2 pb-0.5 pt-1.5" role="presentation">
                Your fonts
              </li>
            )}
            {userFonts.map((f) =>
              fontButton(
                f.id,
                f.name,
                <button
                  type="button"
                  aria-label={`Remove ${f.name}`}
                  data-tip="Remove this font"
                  data-tip-align="end"
                  onClick={() => props.onUserFontRemove(f)}
                  className="bp-btn bp-btn-ghost bp-icon-btn opacity-60 group-hover:opacity-100"
                >
                  <Icon name="trash" size={13} />
                </button>,
              ),
            )}
            {KINDS.map((kind) => (
              <li key={kind} role="presentation">
                <div className="bp-label-caps px-2 pb-0.5 pt-1.5">{FONT_KIND_LABEL[kind]}</div>
                <ul className="m-0 flex list-none flex-col gap-px p-0" role="group" aria-label={FONT_KIND_LABEL[kind]}>
                  {LYRIC_FONTS.filter((f) => f.kind === kind).map((f) => fontButton(f.id, f.label))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
        {missingUserFont && <Hint tone="error">This style uses a font file that isn&apos;t in this browser. Add it again, or pick another font.</Hint>}
        <input ref={fileRef} type="file" accept={FONT_ACCEPT} hidden onChange={(e) => onFile(e.target.files?.[0])} />
        <button type="button" className="bp-btn" disabled={adding} onClick={() => fileRef.current?.click()} data-tip="Use a .ttf, .otf, .woff or .woff2 file. It stays on this computer.">
          <Icon name="upload" size={13} />
          {adding ? "Adding font…" : "Add your own font file"}
        </button>
        {fontMsg && <Hint tone={fontMsg.error ? "error" : undefined}>{fontMsg.text}</Hint>}
        <Row label="Weight" htmlFor="lyric-weight">
          <select
            id="lyric-weight"
            className="bp-field h-[26px] w-full"
            value={nearestWeight(font, style.weight)}
            onChange={(e) => patch({ weight: +e.target.value })}
            disabled={weights.length < 2}
          >
            {weights.map((w) => (
              <option key={w} value={w}>
                {WEIGHT_NAME[w]} · {w}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Italic">
          <Switch checked={style.italic} onChange={(italic) => patch({ italic })} label="Italic" />
        </Row>
        <Row label="Letters">
          <Segmented
            label="Letter case"
            value={style.textCase}
            options={[
              ["none", "As typed", "Keep the lyrics as written"],
              ["upper", "AA", "All capitals"],
              ["lower", "aa", "All lower case"],
              ["title", "Aa", "Capital at the start of each word"],
            ] as const}
            onChange={(textCase) => patch({ textCase })}
          />
        </Row>
      </Section>

      <Section id="text-colour" title="Colour">
        <Row label={style.gradient ? "Top colour" : "Text colour"}>
          <ColorField label="Text colour" value={style.color} onChange={(color) => patch({ color })} />
        </Row>
        <Row label="Gradient" tip="Fade the letters from top to bottom">
          <Switch checked={style.gradient} onChange={(gradient) => patch({ gradient })} label="Gradient" />
        </Row>
        {style.gradient && (
          <Row label="Bottom colour">
            <ColorField label="Bottom colour" value={style.color2} onChange={(color2) => patch({ color2 })} />
          </Row>
        )}
        {slider("opacity", "Opacity", "%")}
        <Row label="Karaoke" tip="Words change colour as the line is sung, timed to the next line">
          <Switch checked={style.karaoke} onChange={(karaoke) => patch({ karaoke })} label="Karaoke highlight" />
        </Row>
        {style.karaoke && (
          <Row label="Sung colour">
            <ColorField label="Sung word colour" value={style.karaokeColor} onChange={(karaokeColor) => patch({ karaokeColor })} />
          </Row>
        )}
      </Section>

      <Section id="text-outline" title="Outline">
        {slider("strokeWidth", "Thickness", "", "Outline thickness; 0 turns it off", 0.5, offIfZero)}
        {style.strokeWidth > 0 && (
          <Row label="Colour">
            <ColorField label="Outline colour" value={style.strokeColor} onChange={(strokeColor) => patch({ strokeColor })} />
          </Row>
        )}
      </Section>

      <Section id="text-shadow" title="Shadow and glow">
        <Row label="Colour">
          <ColorField label="Shadow colour" value={style.shadowColor} onChange={(shadowColor) => patch({ shadowColor })} />
        </Row>
        {slider("shadowBlur", "Softness", "", "Blur of the shadow. With no offset it reads as a glow", 1, offIfZero)}
        {slider("shadowX", "Offset X")}
        {slider("shadowY", "Offset Y")}
        {slider("shadowOpacity", "Strength", "%")}
        <Hint>Set both offsets to 0 and raise Softness for a glow.</Hint>
      </Section>

      <Section id="text-box" title="Background">
        <Segmented
          label="Background"
          value={style.box}
          options={[
            ["none", "None", "No background"],
            ["box", "Box", "One box round the whole line"],
            ["rows", "Per row", "A box behind each row, like subtitles"],
            ["band", "Band", "A band across the whole frame"],
          ] as const}
          onChange={(box) => patch({ box })}
        />
        {style.box !== "none" && (
          <>
            <Row label="Colour">
              <ColorField label="Background colour" value={style.boxColor} onChange={(boxColor) => patch({ boxColor })} />
            </Row>
            {slider("boxOpacity", "Opacity", "%")}
            {slider("boxPadding", "Padding")}
            {style.box !== "band" && slider("boxRadius", "Rounding")}
          </>
        )}
      </Section>

      <Section id="text-layout" title="Layout">
        <Row label="Position">
          <Segmented
            label="Lyric position"
            value={props.pos}
            options={[
              ["top", "Top"],
              ["middle", "Middle"],
              ["bottom", "Bottom"],
            ] as const}
            onChange={props.onPos}
          />
        </Row>
        <Param label="Text size" value={props.size} min={3} max={10} step={0.5} def={props.sizeDefault} onChange={props.onSize} />
        <Row label="Align">
          <Segmented
            label="Text alignment"
            value={style.align}
            options={[
              ["left", "Left"],
              ["center", "Centre"],
              ["right", "Right"],
            ] as const}
            onChange={(align) => patch({ align })}
          />
        </Row>
        {slider("maxWidth", "Max width", "%", "How wide a row can get before it wraps")}
        {slider("lineHeight", "Line height", "%")}
        {slider("letterSpacing", "Letter spacing", "", "Space between letters, in hundredths of the text size")}
        {slider("offsetX", "Nudge X", "%", "Move the captions sideways")}
        {slider("offsetY", "Nudge Y", "%", "Move the captions up or down")}
      </Section>

      <Section id="text-anim" title="Entrance">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-1" role="group" aria-label="How each line comes in">
          {ANIMS.map(([a, label, tip]) => (
            <button key={a} type="button" aria-pressed={style.anim === a} onClick={() => {
                patch({ anim: a });
                props.onPreview();
              }} data-tip={tip} className="bp-btn h-7 px-1.5 text-[11.5px]">
              {label}
            </button>
          ))}
        </div>
        {style.anim !== "none" && slider("animTime", "Duration", " ms", "How long each line takes to come in", 10)}
        <button type="button" className="bp-btn" disabled={style.anim === "none"} onClick={props.onPreview} data-tip="Play the entrance on the current line">
          <Icon name="play" size={12} />
          Preview entrance
        </button>
      </Section>

      <Section id="text-saved" title={`Your text styles${presets.length ? ` (${presets.length})` : ""}`}>
        {presets.length === 0 && <Hint>Save the caption look on its own to reuse it with any song or look.</Hint>}
        <ul className="m-0 flex list-none flex-col gap-px p-0" role="list">
          {presets.map((p) => {
            const on = sameLyricStyle(p.style, style);
            return (
              <li key={p.name} className="group flex items-center gap-1">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    patch(p.style);
                    setMsg(`Loaded “${p.name}”.`);
                  }}
                  className={`flex h-[30px] min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[var(--bp-r)] border-0 px-2 text-left transition-colors ${
                    on ? "bg-[var(--bp-accent-soft)] text-[var(--bp-strong)]" : "bg-transparent text-[var(--bp-text)] hover:bg-[var(--bp-hover)]"
                  }`}
                >
                  <span className="min-w-0 truncate text-[14px]" style={{ fontFamily: cssFamily(p.style.font), fontWeight: p.style.weight, fontStyle: p.style.italic ? "italic" : undefined }}>
                    {p.name}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Duplicate ${p.name}`}
                  data-tip="Duplicate"
                  data-tip-align="end"
                  onClick={() => {
                    const n = copyName(p.name, taken);
                    store([...presets, { name: n, style: p.style }]);
                    setMsg(`Made “${n}”.`);
                  }}
                  className="bp-btn bp-btn-ghost bp-icon-btn opacity-60 group-hover:opacity-100"
                >
                  <Icon name="copy" size={13} />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${p.name}`}
                  data-tip="Delete"
                  data-tip-align="end"
                  onClick={() => {
                    store(presets.filter((x) => x.name !== p.name));
                    setMsg(`Deleted “${p.name}”.`);
                  }}
                  className="bp-btn bp-btn-ghost bp-icon-btn opacity-60 group-hover:opacity-100"
                >
                  <Icon name="trash" size={13} />
                </button>
              </li>
            );
          })}
        </ul>
        <form
          className="flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label className="sr-only" htmlFor="text-style-name">
            Name for this text style
          </label>
          <input
            id="text-style-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder="Name this text style"
            className="bp-field h-7 flex-1"
          />
          <button type="submit" className="bp-btn bp-btn-primary">
            Save
          </button>
        </form>
        <button
          type="button"
          className="bp-btn"
          onClick={() => {
            patch(DEFAULT_LYRIC_STYLE);
            setMsg("Captions back to the default style.");
          }}
          data-tip="Every caption setting back to the default"
        >
          <Icon name="reset" size={13} />
          Reset text style
        </button>
        {msg && (
          <p className="m-0 text-[11.5px] text-[var(--bp-text-2)]" aria-live="polite">
            {msg}
          </p>
        )}
      </Section>
    </>
  );
}

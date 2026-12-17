"use client";
// Title, artist and logo: what they say, where they sit and when they show.
import { FONT_KIND_LABEL, LYRIC_FONTS, type FontKind } from "@/lib/beat-pulse/lyric-style";
import { ANCHORS, DEFAULT_TITLES, type Anchor, type Titles } from "@/lib/beat-pulse/scene";
import { ColorField, Hint, Icon, Param, Row, Section, Segmented, Switch } from "./ui";
import type { UserFont } from "./user-fonts";

type Props = {
  titles: Titles;
  patch: (p: Partial<Titles>) => void;
  userFonts: UserFont[];
  logoName: string;
  onLogo: (f: File | null) => void;
  songName: string;
};

const WHERE: Record<Anchor, string> = {
  tl: "Top left",
  t: "Top",
  tr: "Top right",
  l: "Left",
  c: "Centre",
  r: "Right",
  bl: "Bottom left",
  b: "Bottom",
  br: "Bottom right",
};

function AnchorPicker({ value, onChange, label }: { value: Anchor; onChange: (a: Anchor) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="grid w-[84px] grid-cols-3 gap-[3px]">
      {ANCHORS.map((a) => (
        <button
          key={a}
          type="button"
          aria-label={WHERE[a]}
          aria-pressed={value === a}
          title={WHERE[a]}
          onClick={() => onChange(a)}
          className={`h-[18px] cursor-pointer rounded-[2px] border ${value === a ? "border-[var(--bp-accent)] bg-[var(--bp-accent)]" : "border-[var(--bp-border-strong)] bg-[var(--bp-field)] hover:bg-[var(--bp-hover)]"}`}
        />
      ))}
    </div>
  );
}

export default function TitlesPanel({ titles: s, patch, userFonts, logoName, onLogo, songName }: Props) {
  const kinds = Object.keys(FONT_KIND_LABEL) as FontKind[];
  const D = DEFAULT_TITLES;
  return (
    <>
      <Section id="scene-title" title="Title and artist" actions={<Switch checked={s.on} onChange={(on) => patch({ on })} label="Show title and artist" />}>
        <Row label="Title" htmlFor="title-text">
          <input id="title-text" value={s.title} maxLength={120} placeholder={songName || "Song title"} onChange={(e) => patch({ title: e.target.value })} className="bp-field h-[26px] w-full" />
        </Row>
        <Row label="Artist" htmlFor="artist-text">
          <input id="artist-text" value={s.artist} maxLength={120} placeholder="Artist name" onChange={(e) => patch({ artist: e.target.value })} className="bp-field h-[26px] w-full" />
        </Row>
        {s.on && (s.title.trim() || s.artist.trim()) && (
          <>
            <Row label="Font" htmlFor="title-font">
              <select id="title-font" value={s.font} onChange={(e) => patch({ font: e.target.value })} className="bp-field h-[26px] w-full">
                {userFonts.length > 0 && (
                  <optgroup label="Your fonts">
                    {userFonts.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {kinds.map((k) => (
                  <optgroup key={k} label={FONT_KIND_LABEL[k]}>
                    {LYRIC_FONTS.filter((f) => f.kind === k).map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </Row>
            <Row label="Colour">
              <ColorField label="Title colour" value={s.color} onChange={(color) => patch({ color })} />
            </Row>
            <Param label="Size" value={s.size} min={3} max={18} step={0.5} def={D.size} onChange={(size) => patch({ size })} />
            <Row label="Position">
              <AnchorPicker label="Title position" value={s.pos} onChange={(pos) => patch({ pos })} />
            </Row>
            <Row label="Show">
              <Segmented
                label="When the title shows"
                value={s.show}
                options={[
                  ["intro", "At start"],
                  ["ends", "Start and end"],
                  ["all", "Always"],
                ] as const}
                onChange={(show: Titles["show"]) => patch({ show })}
              />
            </Row>
            {s.show !== "all" && <Param label="For" value={s.seconds} min={2} max={30} step={0.5} unit="s" def={D.seconds} onChange={(seconds) => patch({ seconds })} />}
          </>
        )}
      </Section>
      <Section id="scene-logo" title="Logo" actions={logoName ? <Switch checked={s.logoOn} onChange={(logoOn) => patch({ logoOn })} label="Show logo" /> : undefined}>
        <div className="flex gap-1">
          <label className="bp-btn relative h-8 min-w-0 flex-1 justify-start">
            <Icon name="image" size={13} className="shrink-0 text-[var(--bp-text-2)]" />
            <span className="min-w-0 truncate">{logoName || "Add a logo or watermark…"}</span>
            <span className="absolute left-0 top-0 size-px overflow-hidden opacity-0">
              <input
                type="file"
                accept="image/*"
                aria-label="Logo image"
                className="size-px"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) onLogo(f);
                }}
              />
            </span>
          </label>
          {logoName && (
            <button type="button" aria-label="Remove logo" onClick={() => onLogo(null)} className="bp-btn bp-btn-ghost bp-icon-btn h-8">
              <Icon name="trash" size={13} />
            </button>
          )}
        </div>
        {!logoName && <Hint>A PNG with a see-through background looks best.</Hint>}
        {logoName && s.logoOn && (
          <>
            <Param label="Size" value={s.logoSize} min={4} max={60} unit="%" def={D.logoSize} onChange={(logoSize) => patch({ logoSize })} />
            <Param label="Opacity" value={s.logoOpacity} min={5} max={100} unit="%" def={D.logoOpacity} onChange={(logoOpacity) => patch({ logoOpacity })} />
            <Row label="Position">
              <AnchorPicker label="Logo position" value={s.logoPos} onChange={(logoPos) => patch({ logoPos })} />
            </Row>
          </>
        )}
      </Section>
    </>
  );
}

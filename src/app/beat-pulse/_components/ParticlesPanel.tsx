"use client";
// Particle controls: the style, the shapes (built in, typed or your own
// picture), their colours and how they move.
import { useEffect, useRef } from "react";
import {
  MAX_TEXT,
  PARTICLE_LIMITS,
  STYLE_DEFAULTS,
  DEFAULT_PARTICLES,
  paintShape,
  withStyle,
  type ParticleColor,
  type ParticleOrigin,
  type ParticleSettings,
  type ParticleShape,
  type ParticleStyle,
} from "@/lib/beat-pulse/particles";
import { Hint, Icon, Param, Row, Section, Segmented, SwitchRow } from "./ui";

const STYLES: [ParticleStyle, string, string][] = [
  ["sparks", "Sparks", "Fast streaks that fly out on each hit"],
  ["embers", "Embers", "Glowing bits that rise and flicker"],
  ["snow", "Snow", "Flakes that fall, with a gust on each hit"],
  ["dust", "Dust", "Slow specks floating in the light"],
  ["bokeh", "Bokeh", "Big, soft, out-of-focus lights"],
  ["classic", "Classic", "The original flat dots"],
];
const SHAPES: [Exclude<ParticleShape, "text" | "image">, string][] = [
  ["glow", "Glow"],
  ["streak", "Streak"],
  ["circle", "Circle"],
  ["ring", "Ring"],
  ["square", "Square"],
  ["triangle", "Triangle"],
  ["diamond", "Diamond"],
  ["star", "Star"],
  ["sparkle", "Sparkle"],
  ["heart", "Heart"],
  ["snowflake", "Snowflake"],
  ["note", "Music note"],
  ["bolt", "Lightning"],
  ["petal", "Petal"],
  ["confetti", "Confetti"],
];
const ORIGINS: [ParticleOrigin, string][] = [
  ["auto", "Best for the style"],
  ["edges", "Edges of the picture"],
  ["centre", "Centre"],
  ["top", "Top"],
  ["bottom", "Bottom"],
  ["everywhere", "Everywhere"],
];

function ShapeIcon({ shape }: { shape: ParticleShape }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext("2d");
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, 44, 44);
    g.translate(22, 22);
    g.fillStyle = g.strokeStyle = "#e8e9ec";
    if (shape === "glow") {
      const r = g.createRadialGradient(0, 0, 0, 0, 0, 20);
      r.addColorStop(0, "#fff");
      r.addColorStop(0.25, "rgba(255,255,255,0.75)");
      r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r;
      g.fillRect(-22, -22, 44, 44);
    } else paintShape(g, shape, 17);
  }, [shape]);
  return <canvas ref={ref} width={44} height={44} className="size-[22px]" aria-hidden="true" />;
}

type Props = {
  parts: ParticleSettings;
  patch: (p: Partial<ParticleSettings>) => void;
  on: boolean;
  amountRow: React.ReactNode;
  imageName: string;
  onImage: (f: File | null) => void;
};

export default function ParticlesPanel({ parts: s, patch, on, amountRow, imageName, onImage }: Props) {
  const D = { ...DEFAULT_PARTICLES, ...STYLE_DEFAULTS[s.style] };
  const slider = (k: keyof typeof PARTICLE_LIMITS, label: string, tip?: string, unit = "") => (
    <Param
      label={label}
      tip={tip}
      unit={unit}
      value={s[k]}
      min={PARTICLE_LIMITS[k][0]}
      max={PARTICLE_LIMITS[k][1]}
      def={D[k]}
      format={PARTICLE_LIMITS[k][0] === 0 ? (v) => (v === 0 ? "Off" : `${v}`) : undefined}
      onChange={(v) => patch({ [k]: v })}
    />
  );
  const has = (x: ParticleShape) => s.shapes.includes(x);
  const toggle = (x: ParticleShape) => {
    const next = has(x) ? s.shapes.filter((y) => y !== x) : [...s.shapes, x];
    if (next.length) patch({ shapes: next });
  };
  const classic = s.style === "classic";

  return (
    <Section id="fx-particles" title="Particles">
      {amountRow}
      {!on && <Hint>Turn the amount up to see particles.</Hint>}
      {on && (
        <>
          <div className="grid grid-cols-3 gap-1" role="group" aria-label="Particle style">
            {STYLES.map(([v, name, tip]) => (
              <button key={v} type="button" aria-pressed={s.style === v} data-tip={tip} onClick={() => patch(withStyle(s, v))} className="bp-btn h-7 px-1.5 text-[11.5px]">
                {name}
              </button>
            ))}
          </div>
          {classic ? (
            <Hint>The original flat dots, in the effect colour. Pick another style for shapes, trails and depth.</Hint>
          ) : (
            <>
              <div className="flex items-baseline justify-between pt-1">
                <span className="text-[var(--bp-text-2)]">Shapes</span>
                <span className="text-[10.5px] text-[var(--bp-text-3)]">Pick one or mix several</span>
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(34px,1fr))] gap-1" role="group" aria-label="Particle shapes">
                {SHAPES.map(([v, name]) => (
                  <button key={v} type="button" aria-label={name} aria-pressed={has(v)} title={name} onClick={() => toggle(v)} className="bp-btn h-[30px] px-0">
                    <ShapeIcon shape={v} />
                  </button>
                ))}
              </div>
              <div className="flex gap-1">
                <button type="button" aria-pressed={has("text")} onClick={() => toggle("text")} className="bp-btn h-[30px] w-[104px] shrink-0">
                  Text or emoji
                </button>
                <input
                  aria-label="Particle text or emoji"
                  value={s.text}
                  placeholder="T3, 🔥, ❄️"
                  onChange={(e) => {
                    const text = [...e.target.value].slice(0, MAX_TEXT).join("");
                    patch({ text, ...(text.trim() && !has("text") ? { shapes: s.shapes.join() === D.shapes.join() ? ["text"] : [...s.shapes, "text"] } : {}) });
                  }}
                  className="bp-field h-[30px] w-full"
                />
              </div>
              <div className="flex gap-1">
                {imageName && (
                  <button type="button" aria-pressed={has("image")} onClick={() => toggle("image")} className="bp-btn h-[30px] w-[104px] shrink-0">
                    Your picture
                  </button>
                )}
                <label className="bp-btn relative h-[30px] min-w-0 flex-1 justify-start">
                  <Icon name="image" size={13} className="shrink-0 text-[var(--bp-text-2)]" />
                  <span className="min-w-0 truncate">{imageName || "Use your own picture…"}</span>
                  <span className="absolute left-0 top-0 size-px overflow-hidden opacity-0">
                    <input
                      type="file"
                      accept="image/*"
                      aria-label="Particle picture"
                      className="size-px"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) onImage(f);
                      }}
                    />
                  </span>
                </label>
                {imageName && (
                  <button type="button" aria-label="Remove particle picture" onClick={() => onImage(null)} className="bp-btn bp-btn-ghost bp-icon-btn h-[30px]">
                    <Icon name="trash" size={13} />
                  </button>
                )}
              </div>
              {has("image") && !imageName && <Hint>This look uses a picture as a particle. Add one above; a PNG with a see-through background looks best.</Hint>}
              {s.shapes.length > 1 && <Hint>The first shape you picked shows most.</Hint>}
              <Row label="Colour">
                <Segmented
                  label="Particle colour"
                  value={s.color}
                  options={[
                    ["effect", "Effect", "The effect colour, set under Finish"],
                    ["picture", "Picture", "The main colours of the image or video on screen"],
                    ["rainbow", "Rainbow"],
                    ["white", "White"],
                  ] as const}
                  onChange={(color: ParticleColor) => patch({ color })}
                />
              </Row>
              {(has("image") || has("text")) && (
                <SwitchRow label="Recolour picture and emoji" tip="Off keeps their own colours" checked={s.recolor} onChange={(recolor) => patch({ recolor })} />
              )}
              <Row label="Come from" htmlFor="parts-from">
                <select id="parts-from" value={s.from} onChange={(e) => patch({ from: e.target.value as ParticleOrigin })} className="bp-field h-[26px] w-full">
                  {ORIGINS.map(([v, name]) => (
                    <option key={v} value={v}>
                      {name}
                    </option>
                  ))}
                </select>
              </Row>
              {slider("count", "How many", undefined, "%")}
              {slider("size", "Size", undefined, "%")}
              {slider("speed", "Speed", undefined, "%")}
              {slider("pop", "Beat reaction", "How much they jump, surge or gust on each hit")}
              {slider("twinkle", "Hi-hat twinkle", "Small flashes on the hi-hats")}
              {slider("spin", "Spin", "Turning and tumbling")}
              {slider("trail", "Trails", "Tails of light behind the fast ones")}
              {slider("depth", "Depth", "Makes far ones small and slow, near ones big and soft")}
              {slider("glow", "Glow", "Light around each one")}
            </>
          )}
        </>
      )}
    </Section>
  );
}

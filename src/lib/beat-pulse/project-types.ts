// What a saved T3 project holds. Shared by the page and the server.
/** A file in a project: "song", "font" (captions), "titlefont", "logo", "particle" (your own particle picture) or "clip-<id>". "visual" is the one picture of older projects. */
export type MediaKind = string;
export const isMediaKind = (k: unknown): k is MediaKind => typeof k === "string" && /^(visual|song|font|titlefont|logo|particle|clip-[a-z0-9]{1,16})$/.test(k);

/** The editable part. The page normalizes it on load, so old projects keep opening. */
export type ProjectDoc = {
  aspect: string;
  language: string;
  lyrics: string;
  presetName: string;
  settings: unknown;
  fontId?: string; // set when the captions use an uploaded font, which is saved too
  titleFontId?: string;
  clips?: unknown;
  plan?: unknown;
  titles?: unknown;
  sections?: unknown; // only when changed by hand
  range?: unknown;
  prefs?: unknown;
};
export type MediaInfo = { name: string; type: string; size: number };
export type ProjectSummary = {
  id: string;
  name: string;
  savedAt: number;
  song: string | null;
};
export type Project = { id: string; name: string; savedAt: number; doc: ProjectDoc; media: Partial<Record<MediaKind, MediaInfo>> };

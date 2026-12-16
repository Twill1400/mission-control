// What a saved Beat Pulse project holds. Shared by the page and the server.
export const MEDIA_KINDS = ["visual", "song", "font"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

/** The editable part. The page normalizes it on load, so old projects keep opening. */
export type ProjectDoc = {
  aspect: string;
  language: string;
  lyrics: string;
  presetName: string;
  settings: unknown;
  fontId?: string; // set when the captions use an uploaded font, which is saved too
};
export type MediaInfo = { name: string; type: string; size: number };
export type ProjectSummary = {
  id: string;
  name: string;
  savedAt: number;
  visual: string | null;
  song: string | null;
};
export type Project = { id: string; name: string; savedAt: number; doc: ProjectDoc; media: Partial<Record<MediaKind, MediaInfo>> };

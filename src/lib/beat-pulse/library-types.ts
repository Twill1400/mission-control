// The backed-up library, shared by the page and the server.
export const LIBRARY_KINDS = ["looks", "spectrum", "text"] as const;
export type LibraryKind = (typeof LIBRARY_KINDS)[number];
/** Saved items by name, and uploaded fonts by id (value: the font's name). */
export type Library = Record<LibraryKind, Record<string, unknown>> & { fonts: Record<string, string> };

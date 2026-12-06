// Commands handled directly by the app (no coach request needed).
// Everything else — roleplay, explain in English, word meanings, hints,
// harder/easier — goes to the coach, which is instructed to handle it.

export type LocalCommand =
  | { type: "repeat" }
  | { type: "slower" }
  | { type: "faster" }
  | { type: "pause" }
  | { type: "end" }
  | { type: "mistakes" }
  | { type: "harder" }
  | { type: "easier" };

const RULES: [RegExp, LocalCommand["type"]][] = [
  [/^(please )?(repeat( that| it)?( please)?|say (that|it) again|again|rep[ií]te(lo)?( por favor)?|otra vez|una vez m[aá]s)$/, "repeat"],
  [/^(please )?((speak|talk|go) (more )?slow(er|ly)?|slow(er| down)( please)?|m[aá]s (despacio|lento)( por favor)?|habla m[aá]s despacio)$/, "slower"],
  [/^((speak|talk|go) faster|m[aá]s r[aá]pido)$/, "faster"],
  [/^(pause( the)?( lesson| session)?|pausa|pausar( la (lecci[oó]n|sesi[oó]n))?)$/, "pause"],
  [/^(end|finish|stop)( the)? (session|lesson)$|^(terminar|acabar|finalizar)( la (sesi[oó]n|lecci[oó]n))?$/, "end"],
  [/^(let'?s )?practi[cs]e my mistakes$|^practicar mis errores$/, "mistakes"],
  [/^make it harder$|^m[aá]s dif[ií]cil$/, "harder"],
  [/^make it easier$|^m[aá]s f[aá]cil$/, "easier"],
];

export function parseCommand(input: string): LocalCommand | null {
  const text = input
    .toLowerCase()
    .replace(/[.!?¡¿,"“”]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || text.split(" ").length > 7) return null;
  for (const [re, type] of RULES) if (re.test(text)) return { type } as LocalCommand;
  return null;
}

/** Commands that still go to the coach after local handling. */
export function alsoSendToCoach(c: LocalCommand) {
  return c.type === "mistakes" || c.type === "harder" || c.type === "easier";
}

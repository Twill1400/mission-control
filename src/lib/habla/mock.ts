// Server-only test double used when HABLA_MOCK=1. It lets you exercise the UI
// (audio, mic, corrections, review, storage) without an API key or cost.
// It is NOT a tutor — replies are canned.
import type { CoachRequest, CoachTurn } from "./types";

const ASSESS = [
  "¿A qué te dedicas y dónde trabajas?",
  "¿Qué haces normalmente un día de trabajo?",
  "¿Qué hiciste el fin de semana pasado?",
  "¿Qué planes tienes para el próximo mes?",
  "Si pudieras trabajar en cualquier país, ¿dónde trabajarías y por qué?",
];

export function mockTurn(req: CoachRequest): CoachTurn {
  const last = [...req.history].reverse().find((m) => m.role === "user")?.content ?? "";
  const lower = last.toLowerCase();
  const st = req.state;
  const turn: CoachTurn = {
    reply: "Cuéntame un poco más, por favor.",
    english_note: null,
    corrections: [],
    hint: null,
    new_phrases: [],
    review_results: [],
    profile_update: null,
    level_estimate: null,
    assessment_step: 0,
    struggling: false,
    topic: st.topic || "Getting to know you",
  };

  if (lower.includes("soy cansad")) {
    turn.corrections.push({
      original: "Yo soy cansado",
      corrected: "Estoy cansado",
      explanation: "Use estar for how you feel right now.",
      kind: "error",
      topic: "ser vs estar",
      invite_repeat: true,
    });
    turn.reply = "¿Puedes repetir: «Estoy cansado»?";
    return turn;
  }
  const due = [...st.dueMistakes, ...st.sessionCorrections];
  if (lower.includes("estoy cansad")) {
    const m = due.find((d) => d.corrected.toLowerCase().includes("estoy cansad"));
    const prevCoach = [...req.history].reverse().find((h) => h.role === "assistant")?.content ?? "";
    if (m) {
      turn.review_results.push({
        mistake_id: m.id,
        mode: prevCoach.includes("repetir") ? "repeat" : "independent",
        correct: true,
      });
    }
    turn.reply = "Perfecto. ¿Y por qué estás cansado hoy?";
    return turn;
  }
  if (/hint|pista|ayuda/.test(lower)) {
    turn.hint = "Puedes empezar con: «Normalmente yo…»";
    turn.reply = "Claro. ¿Qué haces normalmente por la mañana?";
    turn.struggling = true;
    return turn;
  }
  if (/english|inglés|ingles/.test(lower)) {
    turn.english_note = "“¿A qué te dedicas?” means “What do you do for a living?”";
    turn.reply = "¿A qué te dedicas?";
    return turn;
  }

  if (st.phase === "intro") {
    if (!req.profile.why) {
      if (req.history.length <= 1) {
        turn.reply = "¡Hola! Soy tu coach de español. ¿Por qué quieres aprender español?";
      } else {
        turn.profile_update = { why: last.slice(0, 120), where_first: null, difficulties: null };
        turn.reply = "Entiendo. ¿Dónde vas a usar el español primero?";
      }
      return turn;
    }
    if (!req.profile.whereFirst) {
      turn.profile_update = { why: null, where_first: last.slice(0, 120), difficulties: null };
      turn.reply = "Muy útil. ¿Qué es lo más difícil del español para ti?";
      return turn;
    }
    turn.profile_update = { why: null, where_first: null, difficulties: last.slice(0, 120) };
    turn.assessment_step = 1;
    turn.reply = `Gracias. Ahora unas preguntas cortas. ${ASSESS[0]}`;
    return turn;
  }
  if (st.phase === "assessment") {
    const n = st.assessmentStep;
    if (n >= 5) {
      turn.assessment_step = 6;
      turn.level_estimate = { level: "A2", confidence: "low", rationale: "Mock estimate for testing." };
      turn.english_note = "Provisional estimate: A2. It will adjust as we practise.";
      turn.reply = "Gracias. Ahora hablemos de tu trabajo con clientes. ¿Qué tipo de clientes tienes?";
      turn.topic = "Work with clients";
      return turn;
    }
    turn.assessment_step = n + 1;
    turn.reply = ASSESS[n];
    return turn;
  }
  if (st.phase === "phrases") {
    turn.reply = "Usa esta frase en una oración: «¿En qué le puedo ayudar?»";
    turn.new_phrases.push({ phrase: "¿En qué le puedo ayudar?", meaning: "How can I help you? (formal)" });
    return turn;
  }
  turn.new_phrases.push({ phrase: "Le envío la propuesta mañana.", meaning: "I'll send you the proposal tomorrow." });
  turn.reply = "Imagina que soy tu cliente. ¿Cuándo me envías la propuesta?";
  turn.topic = "Client meeting roleplay";
  return turn;
}

export function mockSummary() {
  return {
    recap: "Hoy hablamos de tu trabajo y de tus clientes. Recuerda: estoy cansado, con estar.",
    recap_native: "Today we talked about your work and clients. Remember: estar for how you feel.",
    next_focus: "Ser vs estar, and formal phrases for client meetings.",
    phrases: [
      { phrase: "¿En qué le puedo ayudar?", meaning: "How can I help you? (formal)" },
      { phrase: "Le envío la propuesta mañana.", meaning: "I'll send you the proposal tomorrow." },
      { phrase: "Estoy cansado.", meaning: "I'm tired." },
    ],
  };
}

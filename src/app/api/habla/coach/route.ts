// Server route: the only place the Anthropic API key is used.
// The browser never sees the key; it lives in .env.local (git-ignored).
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { CoachTurnSchema, SummarySchema, dynamicState, stableSystemPrompt, summarySystemPrompt } from "@/lib/habla/prompt";
import { mockSummary, mockTurn } from "@/lib/habla/mock";
import type { CoachRequest } from "@/lib/habla/types";

export const runtime = "nodejs";

const MODEL = process.env.COACH_MODEL || "claude-opus-5-5";
const MOCK = process.env.HABLA_MOCK === "1";

function errorResponse(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

function isValid(body: unknown): body is CoachRequest {
  const b = body as CoachRequest;
  return (
    !!b &&
    (b.mode === "turn" || b.mode === "summary") &&
    Array.isArray(b.history) &&
    b.history.length > 0 &&
    b.history.length < 400 &&
    b.history.every((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string") &&
    !!b.settings &&
    !!b.state &&
    !!b.profile
  );
}

/** The API requires the conversation to start with a user turn and alternate cleanly. */
function normaliseHistory(history: CoachRequest["history"]): Anthropic.Beta.BetaMessageParam[] {
  const out: Anthropic.Beta.BetaMessageParam[] = [];
  for (const m of history) {
    const content = m.content.slice(0, 4000);
    const prev = out[out.length - 1];
    if (prev && prev.role === m.role) {
      prev.content = `${prev.content as string}\n\n${content}`;
    } else {
      out.push({ role: m.role, content });
    }
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "bad_request", "Invalid JSON body.");
  }
  if (!isValid(body)) return errorResponse(400, "bad_request", "Malformed coach request.");
  const req = body;

  if (MOCK) {
    await new Promise((r) => setTimeout(r, 400));
    return Response.json(req.mode === "turn" ? { turn: mockTurn(req), mock: true } : { summary: mockSummary(), mock: true });
  }

  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    return errorResponse(
      503,
      "not_configured",
      "The coach isn't set up yet: add ANTHROPIC_API_KEY to .env.local and restart the server.",
    );
  }

  const client = new Anthropic();
  const messages = normaliseHistory(req.history);
  if (!messages.length) return errorResponse(400, "bad_request", "No learner message to answer.");

  try {
    if (req.mode === "turn") {
      const response = await client.beta.messages.parse({
        model: MODEL,
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: [
          {
            type: "text",
            text: stableSystemPrompt(req.settings.targetLanguage, req.settings.nativeLanguage),
            cache_control: { type: "ephemeral" },
          },
          { type: "text", text: dynamicState(req) },
        ],
        output_config: { effort: "low", format: betaZodOutputFormat(CoachTurnSchema) },
        messages,
      });
      if (response.stop_reason === "refusal") {
        return errorResponse(422, "refusal", "The coach couldn't answer that message. Try rephrasing it.");
      }
      if (!response.parsed_output) {
        return errorResponse(502, "bad_output", "The coach sent an unreadable reply. Please retry.");
      }
      const turn = response.parsed_output;
      turn.corrections = turn.corrections.slice(0, Math.max(0, req.settings.maxCorrections));
      return Response.json({ turn });
    }

    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 3000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: summarySystemPrompt(req),
      output_config: { effort: "low", format: betaZodOutputFormat(SummarySchema) },
      messages,
    });
    if (!response.parsed_output) {
      return errorResponse(502, "bad_output", "Couldn't build the summary. Please retry.");
    }
    return Response.json({ summary: response.parsed_output });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return errorResponse(401, "auth", "The Anthropic API key was rejected. Check ANTHROPIC_API_KEY in .env.local.");
    }
    if (error instanceof Anthropic.RateLimitError) {
      return errorResponse(429, "rate_limited", "The coach is busy (rate limit). Wait a moment and retry.");
    }
    if (error instanceof Anthropic.BadRequestError) {
      console.error("[habla] bad request", error.message);
      return errorResponse(400, "api_bad_request", "The coach request was rejected. Please retry.");
    }
    if (error instanceof Anthropic.APIError) {
      console.error("[habla] api error", error.status, error.message);
      return errorResponse(502, "api_error", "The coach service had a problem. Please retry.");
    }
    console.error("[habla] unexpected", error);
    return errorResponse(502, "network", "Couldn't reach the coach service. Check your connection and retry.");
  }
}

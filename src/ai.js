import { config } from "./config.js";

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

function normalizeDelta(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? n : 0;
}

function parseResponse(raw) {
  if (!raw) return { delta: 0, reason: "No response from model." };
  // Strip markdown code fences if the model wrapped its JSON.
  const cleaned = raw
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    return {
      delta: normalizeDelta(parsed.delta),
      reason:
        typeof parsed.reason === "string" && parsed.reason.trim()
          ? parsed.reason.trim()
          : "No reason given.",
    };
  } catch {
    return { delta: 0, reason: "Could not parse model response." };
  }
}

function buildSystemPrompt(rules) {
  const ruleBlock = rules.length
    ? rules.map((r, i) => `${i + 1}. ${r}`).join("\n")
    : "(no custom rules configured yet)";

  return [
    "You are Aurafarm, an aura-judging engine for a Discord server.",
    'Aura is a social score. Good, kind, funny, helpful, or impressive messages',
    "raise a user's aura; toxic, cringe, rude, spammy, or mean messages lower it.",
    "Most ordinary messages have little or no effect.",
    "",
    "You judge ONLY the most recent message (the one explicitly marked TARGET MESSAGE).",
    "The earlier messages are conversational context to help you judge it fairly.",
    "",
    "Server-specific rules you MUST weigh when scoring (these take priority):",
    ruleBlock,
    "",
    "Respond with STRICT JSON and nothing else, in exactly this shape:",
    '{"delta": <nonzero integer>, "reason": "<short explanation, one sentence>"}',
    "There is NO limit on how much aura you can give or take — scale the magnitude",
    "to how strongly the message affects aura. A legendary message can be worth",
    "thousands; a truly heinous one can cost thousands. Be bold but fair.",
    "EVERY message affects aura: NEVER return 0. Even a mundane, low-effort, or",
    "boring message should move aura at least slightly (e.g. -2 to +2).",
    "Positive delta = aura gained, negative delta = aura lost.",
  ].join("\n");
}

/**
 * Ask the model how a message affects the author's aura.
 * @returns {Promise<{delta: number, reason: string}>}
 */
export async function scoreMessage({ content, author, currentAura, rules, contextMessages }) {
  const transcript = contextMessages.length
    ? contextMessages.map((m) => `${m.author}: ${m.content}`).join("\n")
    : "(no earlier messages)";

  const userPrompt = [
    `The author "${author}" currently has ${currentAura ?? 0} aura.`,
    "You may weigh their standing — e.g. someone deep in negative aura clawing back",
    "with a genuinely good message can be rewarded, and arrogance from someone already",
    "high on aura can be judged more harshly — but the message itself is what matters most.",
    "",
    "RECENT CONVERSATION (oldest to newest):",
    transcript,
    "",
    "TARGET MESSAGE (judge only this one):",
    `${author}: ${content}`,
  ].join("\n");

  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.openrouterKey}`,
      "Content-Type": "application/json",
      "X-Title": "Aurafarm",
    },
    body: JSON.stringify({
      model: config.openrouterModel,
      response_format: { type: "json_object" },
      temperature: 0.4,
      messages: [
        { role: "system", content: buildSystemPrompt(rules) },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`OpenRouter error ${response.status}: ${text.slice(0, 300)}`);
  }

  const data = await response.json();
  const raw = data?.choices?.[0]?.message?.content;
  return parseResponse(raw);
}

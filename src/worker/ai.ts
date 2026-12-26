import {
  answerMatchQuestionDeterministic,
  auditAnswerClaims,
  buildVerifiedFactSheet,
  detectRefusalCategory,
  detectUntrackedQuestion,
  moderateChatDeterministic,
  validateLlmAnswerGrounding,
  type VerifiedMatchFactSheet,
} from "../shared/ai-grounding.ts";
import {
  generateGroundedCommentary,
  generateGroundedInningsSummary,
} from "../shared/simulator.ts";
import type {
  AskAuditTrace,
  AskCitation,
  BallEvent,
  InningsSummaryRecord,
  MatchScorecard,
} from "../shared/types.ts";
import type { Env } from "./env.ts";

let lastWorkersAiBallCallAt = 0;
let workersAiDailyCalls = 0;
let workersAiBudgetDay = "";

function canUseWorkersAiForCommentary(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (workersAiBudgetDay !== today) {
    workersAiBudgetDay = today;
    workersAiDailyCalls = 0;
  }
  const now = Date.now();
  // Cap free Workers AI commentary calls to protect the 10k neurons/day free budget
  if (workersAiDailyCalls >= 1500) return false;
  if (now - lastWorkersAiBallCallAt < 2000) return false;
  lastWorkersAiBallCallAt = now;
  workersAiDailyCalls += 1;
  return true;
}

async function callOpenAiCompatible(
  url: string,
  apiKey: string,
  model: string,
  system: string,
  user: string,
  maxTokens = 160,
  temperature = 0.2
): Promise<string | null> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      max_tokens: maxTokens,
      temperature,
    }),
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content?.trim() ?? null;
}

async function callGemini(
  apiKey: string,
  system: string,
  user: string,
  maxTokens = 160,
  temperature = 0.2
): Promise<string | null> {
  // Support both Google Interactions API keys (`AQ....`) and standard AIza keys
  if (apiKey.startsWith("AQ.")) {
    for (const model of ["gemini-3.5-flash-lite", "gemini-4-hydrogen"]) {
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          model,
          input: `${system}\n\n${user}`,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        outputs?: Array<{ text?: string }>;
        steps?: Array<{
          type?: string;
          content?: Array<{ type?: string; text?: string }>;
        }>;
      };
      const textPart =
        data.outputs?.find((o) => typeof o.text === "string")?.text ??
        data.steps
          ?.find((s) => s.type === "model_output")
          ?.content?.find((c) => typeof c.text === "string")?.text;
      if (textPart?.trim()) return textPart.trim();
    }
    return null;
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: {
        maxOutputTokens: maxTokens,
        temperature,
      },
    }),
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? null;
}

async function callWorkersAi(
  ai: Ai | undefined,
  model: string,
  system: string,
  user: string,
  maxTokens = 160,
  temperature = 0.2
): Promise<string | null> {
  if (!ai) return null;
  try {
    const out = (await ai.run(model as Parameters<Ai["run"]>[0], {
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      max_tokens: maxTokens,
      temperature,
    })) as {
      response?: unknown;
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const choiceContent = out?.choices?.[0]?.message?.content;
    if (typeof choiceContent === "string" && choiceContent.trim()) {
      return choiceContent.trim();
    }
    if (typeof out?.response === "string" && out.response.trim()) {
      return out.response.trim();
    }
    if (out?.response && typeof out.response === "object") {
      return JSON.stringify(out.response);
    }
    return null;
  } catch {
    return null;
  }
}

async function runPromptWithFallback(
  env: Env,
  system: string,
  user: string,
  options: { maxTokens?: number; temperature?: number; allowWorkersAi?: boolean } = {}
): Promise<string | null> {
  const maxTokens = options.maxTokens ?? 160;
  const temperature = options.temperature ?? 0.2;

  try {
    if (env.GROQ_API_KEY) {
      const out = await callOpenAiCompatible(
        "https://api.groq.com/openai/v1/chat/completions",
        env.GROQ_API_KEY,
        "llama-3.1-8b-instant",
        system,
        user,
        maxTokens,
        temperature
      );
      if (out) return out;
    }
    if (options.allowWorkersAi !== false && env.AI) {
      const scout = await callWorkersAi(
        env.AI,
        "@cf/meta/llama-4-scout-17b-16e-instruct",
        system,
        user,
        maxTokens,
        temperature
      );
      if (scout) return scout;
      const llama70b = await callWorkersAi(
        env.AI,
        "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        system,
        user,
        maxTokens,
        temperature
      );
      if (llama70b) return llama70b;
    }
    if (env.GEMINI_API_KEY) {
      const out = await callGemini(env.GEMINI_API_KEY, system, user, maxTokens, temperature);
      if (out) return out;
    }
    if (env.OPENROUTER_API_KEY) {
      const out = await callOpenAiCompatible(
        "https://openrouter.ai/api/v1/chat/completions",
        env.OPENROUTER_API_KEY,
        "meta-llama/llama-3.1-8b-instruct:free",
        system,
        user,
        maxTokens,
        temperature
      );
      if (out) return out;
    }
  } catch {
    return null;
  }
  return null;
}

export async function generateAiBallCommentary(
  env: Env,
  ball: BallEvent,
  hasLiveViewers: boolean
): Promise<{ commentary: string; aiGenerated: boolean }> {
  const fallback = generateGroundedCommentary(ball);

  // Throttle per-ball LLM commentary calls even with external keys so interactive Ask/Voice quota is preserved
  if (!hasLiveViewers || !canUseWorkersAiForCommentary()) {
    return { commentary: fallback, aiGenerated: false };
  }

  const ballFacts = {
    over: ball.overDisplay,
    battingTeam: ball.battingTeam,
    striker: ball.striker,
    bowler: ball.bowler,
    runsOffBat: ball.runsOffBat,
    extras: ball.extras,
    extraType: ball.extraType,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatter,
    shotType: ball.shotType,
    scoreAfterBall: `${ball.teamScore}/${ball.teamWickets}`,
  };

  const system =
    "You are a crisp TV cricket commentator. Write EXACTLY ONE lively commentary sentence (max 24 words) describing ONLY the facts in the JSON. NEVER invent ball speed, fielders, crowd details, or numbers not present in the JSON. Do not use markdown or quotes.";
  const user = `Ball JSON: ${JSON.stringify(ballFacts)}`;

  const raw = await runPromptWithFallback(env, system, user, {
    maxTokens: 70,
    temperature: 0.35,
    allowWorkersAi: true,
  });

  if (!raw) {
    return { commentary: fallback, aiGenerated: false };
  }

  const cleaned = raw.replace(/[\r\n]+/g, " ").replace(/^["']|["']$/g, "").trim();
  if (!cleaned || cleaned.length > 200) {
    return { commentary: fallback, aiGenerated: false };
  }

  // Ensure any numbers in commentary match the ball JSON
  const allowed = new Set<string>([
    ball.overDisplay,
    String(ball.over),
    String(ball.ball),
    String(ball.runsOffBat),
    String(ball.extras),
    String(ball.totalRuns),
    String(ball.teamScore),
    String(ball.teamWickets),
    `${ball.teamScore}/${ball.teamWickets}`,
    String(ball.runRate),
    ball.runRate.toFixed(1),
    ball.runRate.toFixed(2),
  ]);
  const nums = cleaned.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
  for (const n of nums) {
    if (!allowed.has(n) && !(Number.isInteger(Number(n)) && Number(n) >= 0 && Number(n) <= 6)) {
      return { commentary: fallback, aiGenerated: false };
    }
  }

  return { commentary: cleaned, aiGenerated: true };
}

const modVerdictCache = new Map<string, { safe: boolean; reason?: string; method: string }>();

export async function moderateChatMessage(
  env: Env,
  text: string
): Promise<{ safe: boolean; reason?: string; method: string }> {
  const deterministic = moderateChatDeterministic(text);
  if (!deterministic.safe) {
    return { safe: false, reason: deterministic.reason, method: "deterministic" };
  }

  const cacheKey = text.trim().toLowerCase();
  const cached = modVerdictCache.get(cacheKey);
  if (cached) return cached;

  const system = `You are a sports fan-chat safety classifier.
Normal excited cricket banter (e.g. "What a six!", "Out!", "Bumrah is fire"), neutral comments, and harmless test strings (e.g. "hello", "test message 6") are SAFE.
Mark UNSAFE only for hate speech, slurs, harassment, targeted personal abuse, threats of violence, or sexually explicit content.
Respond ONLY with strict JSON: {"safe": true} or {"safe": false, "reason": "short reason"}.`;

  let raw: string | null = null;
  const userPrompt = `Fan chat message: ${JSON.stringify(text)}`;
  const llmAttempt = (async (): Promise<string | null> => {
    if (env.AI) {
      const fast = await callWorkersAi(
        env.AI,
        "@cf/ibm-granite/granite-4.0-h-micro",
        system,
        userPrompt,
        50,
        0
      );
      if (fast) return fast;
    }
    return runPromptWithFallback(env, system, userPrompt, {
      maxTokens: 60,
      temperature: 0,
      allowWorkersAi: false,
    });
  })();

  // Keep chat moderation bounded (<1.1s) so 5 rapid sequential posts stay well inside the 10s sliding window
  raw = await Promise.race([
    llmAttempt,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 1100)),
  ]);

  if (!raw) {
    return { safe: true, method: "deterministic-fallback" };
  }

  try {
    const jsonMatch = /\{[\s\S]*\}/.exec(raw);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as { safe?: boolean; reason?: string };
      if (parsed.safe === false) {
        const res = {
          safe: false,
          reason: parsed.reason || "Message flagged by AI moderation for abusive content.",
          method: "llm",
        };
        if (modVerdictCache.size > 256) modVerdictCache.clear();
        modVerdictCache.set(cacheKey, res);
        return res;
      }
    }
  } catch {
    if (/^\s*unsafe\b/i.test(raw)) {
      return {
        safe: false,
        reason: "Message flagged by AI moderation.",
        method: "llm",
      };
    }
  }

  const ok = { safe: true, method: "llm" };
  if (modVerdictCache.size > 256) modVerdictCache.clear();
  modVerdictCache.set(cacheKey, ok);
  return ok;
}

export async function answerAskMatch(
  env: Env,
  question: string,
  scorecard: MatchScorecard,
  inningsSummaries: InningsSummaryRecord[]
): Promise<{
  answer: string;
  grounded: boolean;
  provider: string;
  auditTrace: AskAuditTrace;
  citations: AskCitation[];
}> {
  const startedAt = Date.now();
  const factSheet: VerifiedMatchFactSheet = buildVerifiedFactSheet(scorecard, inningsSummaries);
  const refusalCategory = detectRefusalCategory(question);

  const untrackedRefusal = detectUntrackedQuestion(question);
  if (untrackedRefusal) {
    const audit = auditAnswerClaims(untrackedRefusal, factSheet, refusalCategory);
    return {
      answer: untrackedRefusal,
      grounded: true,
      provider: "guardrail",
      auditTrace: {
        provider: "guardrail",
        latencyMs: Math.max(1, Date.now() - startedAt),
        auditedNumbers: audit.auditedNumbers,
        hallucinationBlocked: false,
        refusalCategory,
      },
      citations: audit.citations,
    };
  }

  const deterministicAnswer = answerMatchQuestionDeterministic(question, factSheet);

  const compactFacts = {
    matchId: factSheet.matchId,
    teams: factSheet.teams,
    status: factSheet.status,
    currentInnings: factSheet.currentInnings,
    oversLimit: factSheet.oversLimit,
    target: factSheet.target,
    requiredRuns: factSheet.requiredRuns,
    requiredRunRate: factSheet.requiredRunRate,
    resultText: factSheet.resultText,
    activeCrease: factSheet.activeCrease,
    lastWicket: factSheet.lastWicket,
    fallOfWickets: factSheet.fallOfWickets,
    topScorerOverall: factSheet.topScorerOverall,
    topBowlerOverall: factSheet.topBowlerOverall,
    innings: factSheet.innings,
    notTrackedFields: factSheet.notTrackedFields,
  };

  const system = `You are Krikbuzz Live Match Analyst.
STRICT GROUNDING RULES:
1. Answer ONLY using VERIFIED_MATCH_DATA JSON below.
2. NEVER invent, guess, or extrapolate any number, speed, weather, career stat, umpire, or player not explicitly present in VERIFIED_MATCH_DATA.
3. If the user asks about anything listed in notTrackedFields or a player/stat not in VERIFIED_MATCH_DATA, explicitly refuse and state what is missing from the stored match data.
4. Keep the answer concise (1-3 sentences), accurate to the exact numbers.`;

  const user = `Question: ${question}\n\nVERIFIED_MATCH_DATA:\n${JSON.stringify(compactFacts)}`;

  const llmRaw = await runPromptWithFallback(env, system, user, {
    maxTokens: 180,
    temperature: 0.1,
    allowWorkersAi: true,
  });

  if (llmRaw && validateLlmAnswerGrounding(llmRaw, factSheet)) {
    const answer = llmRaw.trim();
    const audit = auditAnswerClaims(answer, factSheet, refusalCategory);
    return {
      answer,
      grounded: true,
      provider: "llm-verified",
      auditTrace: {
        provider: "llm-verified",
        latencyMs: Math.max(1, Date.now() - startedAt),
        auditedNumbers: audit.auditedNumbers,
        hallucinationBlocked: false,
        refusalCategory,
      },
      citations: audit.citations,
    };
  }

  const hallucinationBlocked = Boolean(llmRaw && !validateLlmAnswerGrounding(llmRaw, factSheet));
  const audit = auditAnswerClaims(deterministicAnswer, factSheet, refusalCategory);
  return {
    answer: deterministicAnswer,
    grounded: true,
    provider: "deterministic-verified",
    auditTrace: {
      provider: "deterministic-verified",
      latencyMs: Math.max(1, Date.now() - startedAt),
      auditedNumbers: audit.auditedNumbers,
      hallucinationBlocked,
      refusalCategory,
    },
    citations: audit.citations,
  };
}

export async function generateAiInningsSummary(
  env: Env,
  scorecard: MatchScorecard,
  inningsNum: number
): Promise<InningsSummaryRecord | null> {
  const baseline = generateGroundedInningsSummary(scorecard, inningsNum);
  if (!baseline) return null;

  const inn = scorecard.innings.find((i) => i.innings === inningsNum);
  if (!inn) return baseline;

  const factSheet = buildVerifiedFactSheet(scorecard, []);
  const system = `You are a cricket analyst summarizing a completed innings.
Using ONLY the verified innings JSON below, return strict JSON:
{"summary":"one concise sentence","highlights":["highlight 1","highlight 2","highlight 3"]}
Include exact verified runs, balls, overs, and wickets. Never invent any numbers or players not in the JSON.`;

  const payload = {
    innings: inn.innings,
    battingTeam: inn.battingTeam,
    bowlingTeam: inn.bowlingTeam,
    score: `${inn.runs}/${inn.wickets}`,
    overs: inn.overs,
    runRate: inn.runRate,
    fours: inn.fours,
    sixes: inn.sixes,
    extras: inn.extras.total,
    batsmen: inn.batsmen,
    bowlers: inn.bowlers,
    oversList: inn.oversList.map((o) => ({ over: o.over, runs: o.runs, wickets: o.wickets })),
  };

  const raw = await runPromptWithFallback(env, system, JSON.stringify(payload), {
    maxTokens: 240,
    temperature: 0.2,
    allowWorkersAi: true,
  });

  if (!raw) return baseline;
  try {
    const match = /\{[\s\S]*\}/.exec(raw);
    if (!match) return baseline;
    const parsed = JSON.parse(match[0]) as { summary?: string; highlights?: string[] };
    if (
      typeof parsed.summary === "string" &&
      Array.isArray(parsed.highlights) &&
      parsed.highlights.length === 3 &&
      validateLlmAnswerGrounding(parsed.summary, factSheet) &&
      parsed.highlights.every((h) => typeof h === "string" && validateLlmAnswerGrounding(h, factSheet))
    ) {
      return {
        ...baseline,
        summary: parsed.summary.trim(),
        highlights: parsed.highlights.map((h) => h.trim()),
      };
    }
  } catch {
    return baseline;
  }
  return baseline;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(""));
}

async function transcribeWithGemini(
  apiKey: string,
  base64Audio: string,
  contentType: string
): Promise<{ transcript: string; provider: string } | null> {
  const rawMime = contentType.split(";")[0].trim().toLowerCase();
  const mimeType =
    rawMime === "audio/webm" ||
    rawMime === "audio/wav" ||
    rawMime === "audio/mp4" ||
    rawMime === "audio/ogg" ||
    rawMime === "audio/mpeg" ||
    rawMime === "audio/aac"
      ? rawMime
      : "audio/webm";
  const prompt =
    "Transcribe the spoken cricket question accurately as plain text only.";

  for (const genModel of [
    "gemini-3.5-transcribe",
    "gemini-transcribe-1",
    "gemini-flash-lite-latest",
    "gemini-flash-latest",
  ]) {
    try {
      const endpoint = apiKey.startsWith("AQ.")
        ? `https://generativelanguage.googleapis.com/v1beta/models/${genModel}:generateContent`
        : `https://generativelanguage.googleapis.com/v1beta/models/${genModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (apiKey.startsWith("AQ.")) headers["x-goog-api-key"] = apiKey;

      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: base64Audio } },
              ],
            },
          ],
          generationConfig: { maxOutputTokens: 120, temperature: 0 },
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{
            content?: {
              parts?: Array<{
                text?: string;
                audioTranscription?: { text?: string };
              }>;
            };
          }>;
        };
        const part = data.candidates?.[0]?.content?.parts?.[0];
        const text = (part?.audioTranscription?.text ?? part?.text)?.trim();
        if (text) return { transcript: text, provider: genModel };
      } else {
        console.error("[STT] gemini generateContent status:", genModel, res.status, await res.text());
      }
    } catch (err) {
      console.error("[STT] gemini generateContent error:", genModel, err);
    }
  }

  return null;
}

/**
 * Transcribes mobile/desktop microphone audio via dedicated Gemini audio models,
 * Groq Whisper, or Cloudflare Workers AI Whisper.
 */
export async function transcribeAudioQuestion(
  env: Env,
  audioBytes: Uint8Array,
  contentType = "audio/wav"
): Promise<{ transcript: string; provider: string } | null> {
  if (audioBytes.length < 64) return null;

  const base64Audio = bytesToBase64(audioBytes);

  if (env.GEMINI_API_KEY) {
    const geminiResult = await transcribeWithGemini(env.GEMINI_API_KEY, base64Audio, contentType);
    if (geminiResult) return geminiResult;
  }

  if (env.AI) {
    try {
      const turbo = (await env.AI.run(
        "@cf/openai/whisper-large-v3-turbo" as Parameters<Ai["run"]>[0],
        { audio: base64Audio } as never
      )) as { text?: string };
      const text = turbo?.text?.trim();
      if (text) {
        return { transcript: text, provider: "@cf/openai/whisper-large-v3-turbo" };
      }
    } catch (err) {
      console.error("[STT] whisper-large-v3-turbo error:", err);
    }
  }

  if (env.GROQ_API_KEY) {
    try {
      const form = new FormData();
      const copy = new Uint8Array(audioBytes.byteLength);
      copy.set(audioBytes);
      const ext = contentType.includes("mp4")
        ? "m4a"
        : contentType.includes("wav")
          ? "wav"
          : contentType.includes("ogg")
            ? "ogg"
            : "webm";
      form.append("file", new Blob([copy.buffer], { type: contentType }), `voice.${ext}`);
      form.append("model", "whisper-large-v3-turbo");
      form.append("language", "en");
      const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` },
        body: form,
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = (await res.json()) as { text?: string };
        const text = data.text?.trim();
        if (text) return { transcript: text, provider: "groq-whisper-large-v3-turbo" };
      }
    } catch (err) {
      console.error("[STT] groq whisper error:", err);
    }
  }

  if (env.AI) {
    try {
      const std = (await env.AI.run("@cf/openai/whisper" as Parameters<Ai["run"]>[0], {
        audio: Array.from(audioBytes),
      } as never)) as { text?: string };
      const text = std?.text?.trim();
      if (text) {
        return { transcript: text, provider: "@cf/openai/whisper" };
      }
    } catch (err) {
      console.error("[STT] whisper error:", err);
    }
  }

  return null;
}

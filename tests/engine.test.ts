import { describe, expect, it } from "vitest";
import { SHARE_CARD_TEMPLATES } from "../src/react-app/lib/shareCard.ts";
import {
  answerMatchQuestionDeterministic,
  auditAnswerClaims,
  buildVerifiedFactSheet,
  detectRefusalCategory,
  detectUntrackedQuestion,
  moderateChatDeterministic,
  validateLlmAnswerGrounding,
} from "../src/shared/ai-grounding.ts";
import {
  buildMatchScorecard,
  computeBallSha256,
  computeBucket,
  computeCurrentPartnership,
  computeOversDisplay,
  computeRunRate,
  computeWinProbability,
  isOverLockedForPrediction,
  mapShotToSector,
  runMonteCarloMatchSim,
  scorePrediction,
  summarizeLatencySla,
} from "../src/shared/cricket.ts";
import {
  generateGroundedInningsSummary,
  getFixturePreset,
  simulateNextBall,
} from "../src/shared/simulator.ts";
import type { BallEvent } from "../src/shared/types.ts";
import {
  buildInitialSeedChat,
  buildLiveStadiumChatMessage,
  INITIAL_LEADERBOARD_SEED,
  pickCrowdOverPredictions,
} from "../src/shared/stadium-chat.ts";
import {
  base64UrlDecode,
  base64UrlEncode,
  buildVapidAuthorizationHeader,
  encryptWebPushPayload,
  generateVapidKeyPair,
} from "../src/worker/webpush.ts";

describe("Cricket Scoring & Overs Math (M2)", () => {
  it("counts legal balls only for overs display while including extras in run rate", () => {
    expect(computeOversDisplay(0)).toBe("0.0");
    expect(computeOversDisplay(1)).toBe("0.1");
    expect(computeOversDisplay(6)).toBe("1.0");
    expect(computeOversDisplay(14)).toBe("2.2");
    expect(computeRunRate(24, 12)).toBe(12);
    expect(computeRunRate(0, 0)).toBe(0);
  });

  it("handles wides and no-balls without advancing legal ball count", () => {
    const fixture = getFixturePreset(0);
    const meta = {
      matchId: "demo",
      matchCycle: 1,
      oversLimit: 10,
      teamA: fixture.teamA.name,
      teamB: fixture.teamB.name,
      teamAShort: fixture.teamA.short,
      teamBShort: fixture.teamB.short,
    };

    const balls: BallEvent[] = [];
    let sc = buildMatchScorecard(balls, meta);

    // Ball 1: Wide (1 extra, 0 legal balls)
    const b1 = simulateNextBall(sc, balls, 1, fixture, { extraType: "wide", extras: 1 });
    expect(b1.isLegal).toBe(false);
    expect(b1.overDisplay).toBe("0.0");
    expect(b1.teamScore).toBe(1);
    balls.push(b1);
    sc = buildMatchScorecard(balls, meta);
    expect(sc.overStarted).toBe(true);
    expect(sc.currentOver).toBe(1);

    // Ball 2: Legal 4 runs (now 0.1)
    const b2 = simulateNextBall(sc, balls, 2, fixture, { runs: 4 });
    expect(b2.isLegal).toBe(true);
    expect(b2.overDisplay).toBe("0.1");
    expect(b2.teamScore).toBe(5);
    balls.push(b2);
    sc = buildMatchScorecard(balls, meta);
    expect(sc.innings[0].runs).toBe(5);
    expect(sc.innings[0].overs).toBe("0.1");
    expect(sc.innings[0].extras.wides).toBe(1);
  });
});

describe("Over Prediction Locking & Scoring (M4)", () => {
  it("computes buckets and awards 10 for exact, 3 for adjacent, 0 otherwise", () => {
    expect(computeBucket(0)).toBe("0-5");
    expect(computeBucket(5)).toBe("0-5");
    expect(computeBucket(6)).toBe("6-10");
    expect(computeBucket(10)).toBe("6-10");
    expect(computeBucket(11)).toBe("11+");

    expect(scorePrediction("0-5", 4)).toBe(10);
    expect(scorePrediction("0-5", 8)).toBe(3);
    expect(scorePrediction("0-5", 14)).toBe(0);

    expect(scorePrediction("6-10", 9)).toBe(10);
    expect(scorePrediction("6-10", 2)).toBe(3);
    expect(scorePrediction("6-10", 15)).toBe(3);

    expect(scorePrediction("11+", 18)).toBe(10);
    expect(scorePrediction("11+", 7)).toBe(3);
    expect(scorePrediction("11+", 3)).toBe(0);
  });

  it("locks over predictions as soon as the over starts", () => {
    const fixture = getFixturePreset(0);
    const meta = {
      matchId: "demo",
      matchCycle: 1,
      oversLimit: 10,
      teamA: fixture.teamA.name,
      teamB: fixture.teamB.name,
      teamAShort: fixture.teamA.short,
      teamBShort: fixture.teamB.short,
    };

    const balls: BallEvent[] = [];
    let sc = buildMatchScorecard(balls, meta);
    // Before ball 1, Over 1 is open
    expect(isOverLockedForPrediction(sc, 1, 1).locked).toBe(false);

    // Bowl ball 1 -> Over 1 locks immediately, Over 2 stays open
    balls.push(simulateNextBall(sc, balls, 1, fixture, { runs: 1 }));
    sc = buildMatchScorecard(balls, meta);
    expect(isOverLockedForPrediction(sc, 1, 1).locked).toBe(true);
    expect(isOverLockedForPrediction(sc, 1, 2).locked).toBe(false);
  });
});

describe("AI Grounding, Refusal & Moderation (M5, M6, G2)", () => {
  it("refuses untracked stats like bowling speed or weather and validates grounded numbers", () => {
    const fixture = getFixturePreset(0);
    const meta = {
      matchId: "demo",
      matchCycle: 1,
      oversLimit: 10,
      teamA: fixture.teamA.name,
      teamB: fixture.teamB.name,
      teamAShort: fixture.teamA.short,
      teamBShort: fixture.teamB.short,
    };

    const balls: BallEvent[] = [];
    let sc = buildMatchScorecard(balls, meta);
    for (let i = 1; i <= 6; i++) {
      const b = simulateNextBall(sc, balls, i, fixture, { runs: i === 6 ? 6 : 2 });
      balls.push(b);
      sc = buildMatchScorecard(balls, meta);
    }

    const factSheet = buildVerifiedFactSheet(sc);
    expect(detectUntrackedQuestion("What was Bumrah's bowling speed in kmph?")).not.toBeNull();
    expect(detectUntrackedQuestion("What is the stadium weather forecast?")).not.toBeNull();

    const topScorerAnswer = answerMatchQuestionDeterministic("Who is the top scorer?", factSheet);
    expect(topScorerAnswer).toContain("runs");
    expect(validateLlmAnswerGrounding("Top scorer has 16 runs in 6 balls.", factSheet)).toBe(true);
    // Reject hallucinated number 149 km/h or invented 99 runs
    expect(validateLlmAnswerGrounding("He scored 99 runs at 149 km/h.", factSheet)).toBe(false);

    const summary = generateGroundedInningsSummary(sc, 1);
    expect(summary).not.toBeNull();
    expect(summary?.highlights.length).toBe(3);
  });

  it("blocks abusive chat messages deterministically while allowing cricket banter", () => {
    expect(moderateChatDeterministic("What a six by Virat! Go India!").safe).toBe(true);
    expect(moderateChatDeterministic("You are a complete asshole").safe).toBe(false);
    expect(moderateChatDeterministic("Join scam http://bit.ly/free").safe).toBe(false);
  });
});

describe("Win Probability, Partnership & Shot Sectors (Extra Analytics)", () => {
  it("computes bounded win probabilities summing to 100 across 1st and 2nd innings", () => {
    const fixture = getFixturePreset(0);
    const meta = {
      matchId: "demo",
      matchCycle: 1,
      oversLimit: 10,
      teamA: fixture.teamA.name,
      teamB: fixture.teamB.name,
      teamAShort: fixture.teamA.short,
      teamBShort: fixture.teamB.short,
    };
    const balls: BallEvent[] = [];
    let sc = buildMatchScorecard(balls, meta);
    const initial = computeWinProbability(sc);
    expect(initial.teamAProb + initial.teamBProb).toBe(100);
    expect(initial.teamAProb).toBe(50);

    for (let i = 1; i <= 6; i++) {
      const b = simulateNextBall(sc, balls, i, fixture, { runs: 6 });
      balls.push(b);
      sc = buildMatchScorecard(balls, meta);
    }
    const surged = computeWinProbability(sc);
    expect(surged.teamAProb + surged.teamBProb).toBe(100);
    expect(surged.teamAProb).toBeGreaterThan(55);
  });

  it("tracks current unbroken partnership and resets cleanly after a wicket", () => {
    const fixture = getFixturePreset(0);
    const meta = {
      matchId: "demo",
      matchCycle: 1,
      oversLimit: 10,
      teamA: fixture.teamA.name,
      teamB: fixture.teamB.name,
      teamAShort: fixture.teamA.short,
      teamBShort: fixture.teamB.short,
    };
    const balls: BallEvent[] = [];
    let sc = buildMatchScorecard(balls, meta);
    balls.push(simulateNextBall(sc, balls, 1, fixture, { runs: 4 }));
    sc = buildMatchScorecard(balls, meta);
    balls.push(simulateNextBall(sc, balls, 2, fixture, { wicket: true }));
    sc = buildMatchScorecard(balls, meta);
    balls.push(simulateNextBall(sc, balls, 3, fixture, { runs: 6 }));
    balls.push(simulateNextBall(sc, balls, 4, fixture, { runs: 2 }));

    const p = computeCurrentPartnership(balls, 1);
    expect(p.runs).toBe(8);
    expect(p.balls).toBe(2);
    expect(p.sixes).toBe(1);
    expect(p.fours).toBe(0);
  });

  it("maps shot descriptions into deterministic wagon-wheel sectors", () => {
    expect(mapShotToSector("Cracking Cover Drive", 10).sector).toBe("Extra Cover");
    expect(mapShotToSector("Pick-up Pull", 12).sector).toBe("Deep Midwicket");
    expect(mapShotToSector("Fine Leg flick", 14).sector).toBe("Fine Leg");
  });
});

describe("Cryptographic Ledger, Monte Carlo Simulator & Two-Stage AI Citations", () => {
  it("computes deterministic chained SHA-256 digests and detects payload tampering", async () => {
    const fixture = getFixturePreset(0);
    const meta = {
      matchId: "demo",
      matchCycle: 1,
      oversLimit: 10,
      teamA: fixture.teamA.name,
      teamB: fixture.teamB.name,
      teamAShort: fixture.teamA.short,
      teamBShort: fixture.teamB.short,
    };
    const b1 = simulateNextBall(buildMatchScorecard([], meta), [], 1, fixture, { runs: 4 });
    const h1 = await computeBallSha256(b1, "GENESIS");
    expect(h1).toHaveLength(32);

    const b2 = simulateNextBall(buildMatchScorecard([b1], meta), [b1], 2, fixture, { runs: 6 });
    const h2 = await computeBallSha256(b2, h1);
    expect(h2).toHaveLength(32);
    expect(h2).not.toBe(h1);

    // Mutating totalRuns breaks verification cleanly
    const tampered = { ...b2, totalRuns: b2.totalRuns + 1 };
    const h2Tampered = await computeBallSha256(tampered, h1);
    expect(h2Tampered).not.toBe(h2);
  });

  it("runs 1500-trial Monte Carlo simulation with ordered P10 <= P50 <= P90 cones and EV forecast", () => {
    const fixture = getFixturePreset(0);
    const meta = {
      matchId: "demo",
      matchCycle: 2,
      oversLimit: 10,
      teamA: fixture.teamA.name,
      teamB: fixture.teamB.name,
      teamAShort: fixture.teamA.short,
      teamBShort: fixture.teamB.short,
    };
    const balls: BallEvent[] = [];
    let sc = buildMatchScorecard(balls, meta);
    for (let i = 1; i <= 12; i++) {
      const b = simulateNextBall(sc, balls, i, fixture, { runs: i % 3 === 0 ? 4 : 1 });
      balls.push(b);
      sc = buildMatchScorecard(balls, meta);
    }

    const mc = runMonteCarloMatchSim(sc, 1500);
    expect(mc.trials).toBe(1500);
    expect(mc.winProbA + mc.winProbB).toBe(100);
    expect(mc.projectedFinal.p10).toBeLessThanOrEqual(mc.projectedFinal.p50);
    expect(mc.projectedFinal.p50).toBeLessThanOrEqual(mc.projectedFinal.p90);
    expect(mc.overCones.length).toBeGreaterThan(0);
    const sumPct = mc.nextOverForecast.reduce((acc, f) => acc + f.probPct, 0);
    expect(sumPct).toBe(100);
  });

  it("extracts claim citations and detects untracked refusal categories", () => {
    const fixture = getFixturePreset(0);
    const meta = {
      matchId: "demo",
      matchCycle: 1,
      oversLimit: 10,
      teamA: fixture.teamA.name,
      teamB: fixture.teamB.name,
      teamAShort: fixture.teamA.short,
      teamBShort: fixture.teamB.short,
    };
    const balls: BallEvent[] = [];
    let sc = buildMatchScorecard(balls, meta);
    for (let i = 1; i <= 6; i++) {
      balls.push(simulateNextBall(sc, balls, i, fixture, { runs: 4 }));
      sc = buildMatchScorecard(balls, meta);
    }
    const factSheet = buildVerifiedFactSheet(sc);
    expect(detectRefusalCategory("What was Bumrah speed in kmph?")).toBe("ball_speed_kmh");
    expect(detectRefusalCategory("Predict who will win")).toBe("future_outcomes");

    const topAns = answerMatchQuestionDeterministic("Who is the top scorer?", factSheet);
    const audit = auditAnswerClaims(topAns, factSheet, null);
    expect(audit.auditedNumbers.length).toBeGreaterThan(0);
    expect(audit.citations.some((c) => c.label.includes("Top Scorer"))).toBe(true);
  });
});

describe("Complete Web Push Cryptography (VAPID ES256 + RFC 8291 aes128gcm)", () => {
  const ab = (bytes: Uint8Array): ArrayBuffer => {
    const out = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(out).set(bytes);
    return out;
  };

  it("generates verifiable VAPID ES256 JWTs and round-trip RFC 8291 encrypted push payloads", async () => {
    const vapid = await generateVapidKeyPair("mailto:test@krikbuzz.live");
    expect(base64UrlDecode(vapid.publicKey).length).toBe(65);

    const endpoint = "https://fcm.googleapis.com/fcm/send/test-sub-token";
    const authHeader = await buildVapidAuthorizationHeader(endpoint, vapid);
    expect(authHeader.startsWith("vapid t=")).toBe(true);
    const match = /^vapid t=([^,]+), k=([^\s]+)$/.exec(authHeader);
    expect(match).not.toBeNull();
    const jwt = match![1];
    const [hPart, pPart, sigPart] = jwt.split(".");
    const verifiedPubKey = await crypto.subtle.importKey(
      "raw",
      ab(base64UrlDecode(match![2])),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    const sigOk = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      verifiedPubKey,
      ab(base64UrlDecode(sigPart)),
      ab(new TextEncoder().encode(`${hPart}.${pPart}`))
    );
    expect(sigOk).toBe(true);

    // Simulate subscriber P-256 ECDH keypair + 16-byte auth secret and decrypt the payload
    const uaPair = (await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveBits"]
    )) as CryptoKeyPair;
    const uaRaw = new Uint8Array((await crypto.subtle.exportKey("raw", uaPair.publicKey)) as ArrayBuffer);
    const authSecret = crypto.getRandomValues(new Uint8Array(16));

    const payloadObj = { type: "WICKET_ALERT", seq: 42, title: "WICKET! IND 88/2" };
    const encrypted = await encryptWebPushPayload(
      JSON.stringify(payloadObj),
      base64UrlEncode(uaRaw),
      base64UrlEncode(authSecret)
    );

    const salt = encrypted.slice(0, 16);
    const idLen = encrypted[20];
    expect(idLen).toBe(65);
    const asPublic = encrypted.slice(21, 21 + 65);
    const ciphertext = encrypted.slice(21 + 65);

    const asKey = await crypto.subtle.importKey(
      "raw",
      ab(asPublic),
      { name: "ECDH", namedCurve: "P-256" },
      true,
      []
    );
    const ecdhSecret = await crypto.subtle.deriveBits(
      { name: "ECDH", public: asKey },
      uaPair.privateKey,
      256
    );
    const te = new TextEncoder();
    const keyInfo = new Uint8Array([...te.encode("WebPush: info\0"), ...uaRaw, ...asPublic]);
    const ecdhHkdf = await crypto.subtle.importKey("raw", ecdhSecret, "HKDF", false, ["deriveBits"]);
    const ikm = await crypto.subtle.deriveBits(
      { name: "HKDF", hash: "SHA-256", salt: ab(authSecret), info: ab(keyInfo) },
      ecdhHkdf,
      256
    );
    const ikmHkdf = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    const [cek, nonce] = await Promise.all([
      crypto.subtle.deriveBits(
        { name: "HKDF", hash: "SHA-256", salt: ab(salt), info: ab(te.encode("Content-Encoding: aes128gcm\0")) },
        ikmHkdf,
        128
      ),
      crypto.subtle.deriveBits(
        { name: "HKDF", hash: "SHA-256", salt: ab(salt), info: ab(te.encode("Content-Encoding: nonce\0")) },
        ikmHkdf,
        96
      ),
    ]);
    const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["decrypt"]);
    const decrypted = new Uint8Array(
      await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, aesKey, ab(ciphertext))
    );
    expect(decrypted[decrypted.length - 1]).toBe(0x02);
    const decodedJson = JSON.parse(new TextDecoder().decode(decrypted.slice(0, -1)));
    expect(decodedJson).toEqual(payloadObj);
  });
});

describe("Ask AI Specific Queries (Last Wicket, Current Match) & Hinglish Chat", () => {
  it("answers last wicket, out batsman, current match, and active bowler accurately", () => {
    const fixture = getFixturePreset(1);
    const meta = {
      matchId: "mi-csk",
      matchCycle: 1,
      oversLimit: 10,
      teamA: fixture.teamA.name,
      teamB: fixture.teamB.name,
      teamAShort: fixture.teamA.short,
      teamBShort: fixture.teamB.short,
    };
    const balls: BallEvent[] = [];
    let sc = buildMatchScorecard(balls, meta);
    balls.push(simulateNextBall(sc, balls, 1, fixture, { runs: 4 }));
    sc = buildMatchScorecard(balls, meta);
    const wBall = simulateNextBall(sc, balls, 2, fixture, { isWicket: true, wicketType: "bowled" });
    balls.push(wBall);
    sc = buildMatchScorecard(balls, meta);

    const facts = buildVerifiedFactSheet(sc);
    expect(facts.lastWicket).not.toBeNull();

    const lwAns = answerMatchQuestionDeterministic("last wicket out batsman", facts);
    expect(lwAns).toContain(wBall.dismissedBatter!);
    expect(lwAns).toContain("last wicket");

    const cmAns = answerMatchQuestionDeterministic("current match", facts);
    expect(cmAns).toContain(fixture.teamA.name);
    expect(cmAns).toContain(fixture.teamB.name);
    expect(cmAns).toContain("\n• ");

    const cmAudit = auditAnswerClaims(cmAns, facts);
    expect(cmAudit.citations.some((c) => c.label === "Inn 1")).toBe(true);
    expect(cmAudit.citations.every((c) => !c.label.includes("Scorecard"))).toBe(true);

    const seedMsgs = buildInitialSeedChat(fixture.teamA.name, fixture.teamB.name);
    expect(seedMsgs.length).toBeGreaterThanOrEqual(14);
    for (const sm of seedMsgs) {
      expect(moderateChatDeterministic(sm.text).safe).toBe(true);
    }
    const liveMeme = buildLiveStadiumChatMessage(wBall, sc);
    expect(liveMeme.text).toContain(wBall.dismissedBatter!);
    expect(moderateChatDeterministic(liveMeme.text).safe).toBe(true);

    // Ensure consecutive regular deliveries produce distinct varied Hinglish lines (no +7+1 mod 8 repeats)
    let prevText: string | null = null;
    for (let s = 3; s <= 14; s++) {
      const nb = simulateNextBall(sc, balls, s, fixture, { runs: 1 });
      balls.push(nb);
      sc = buildMatchScorecard(balls, meta);
      const cm = buildLiveStadiumChatMessage(nb, sc, prevText);
      expect(cm.text).not.toBe(prevText);
      expect(moderateChatDeterministic(cm.text).safe).toBe(true);
      prevText = cm.text;
    }
  });

  it("provides valid sample leaderboard seeds and deterministic over picks", () => {
    expect(INITIAL_LEADERBOARD_SEED.length).toBeGreaterThanOrEqual(10);
    const ids = new Set(INITIAL_LEADERBOARD_SEED.map((e) => e.userId));
    expect(ids.size).toBe(INITIAL_LEADERBOARD_SEED.length);
    for (const e of INITIAL_LEADERBOARD_SEED) {
      expect(e.userId.startsWith("sim_pred_")).toBe(true);
      expect(e.points).toBeGreaterThan(0);
    }

    const picks = pickCrowdOverPredictions(5, 1, 3);
    expect(picks.length).toBe(5);
    expect(new Set(picks.map((p) => p.userId)).size).toBe(5);
    for (const p of picks) {
      expect(["0-5", "6-10", "11+"]).toContain(p.bucket);
    }
  });

  it("summarizes delivery SLA latency percentiles accurately", () => {
    expect(summarizeLatencySla([])).toEqual({
      p50Ms: null,
      p95Ms: null,
      maxMs: null,
      lastMs: null,
    });
    const summary = summarizeLatencySla([45, 120, 30, 85, 210, 60, 40]);
    expect(summary.p50Ms).toBe(60);
    expect(summary.p95Ms).toBeGreaterThanOrEqual(120);
    expect(summary.maxMs).toBe(210);
    expect(summary.lastMs).toBe(40);
  });

  it("exposes all 6 share card templates with Stadium Pass (08) default", () => {
    expect(SHARE_CARD_TEMPLATES.map((t) => t.code)).toEqual(["08", "01", "03", "05", "07", "11"]);
    expect(SHARE_CARD_TEMPLATES[0].id).toBe("stadium-pass");
  });
});

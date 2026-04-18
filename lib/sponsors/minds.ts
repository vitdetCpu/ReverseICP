import mindsFixture from "../fixtures/minds-clone-response.json";
import type { SponsorCall } from "../types";
import { errMessage, withTimeout } from "./utils";

export interface MindsCloneResult {
  call: SponsorCall;
  data: typeof mindsFixture;
}

const ACTOR = "minds/clone-render";
const TIMEOUT_MS = 60_000;

export async function mindsGenerateClone(
  script: string
): Promise<MindsCloneResult> {
  const started = Date.now();
  const apiKey = process.env.MINDS_API_KEY;
  const apiUrl = process.env.MINDS_API_URL;
  if (!apiKey) {
    return {
      call: {
        sponsor: "minds",
        actor: ACTOR,
        mode: "fixture",
        ms: Date.now() - started,
        note: "no MINDS_API_KEY — fixture",
      },
      data: mindsFixture,
    };
  }
  if (!apiUrl) {
    return {
      call: {
        sponsor: "minds",
        actor: ACTOR,
        mode: "fixture",
        ms: Date.now() - started,
        note: "MINDS_API_URL not set — fixture (key present)",
      },
      data: mindsFixture,
    };
  }

  const abort = new AbortController();
  try {
    const res = await withTimeout(
      fetch(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          script: script.slice(0, 4000),
          voiceId: process.env.MINDS_VOICE_ID ?? "founder-default",
          format: "mp4",
        }),
        signal: abort.signal,
      }),
      TIMEOUT_MS,
      abort
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as Partial<typeof mindsFixture>;
    if (!json.videoUrl || !json.audioUrl) {
      throw new Error("missing videoUrl/audioUrl in response");
    }
    return {
      call: {
        sponsor: "minds",
        actor: ACTOR,
        mode: "real",
        ms: Date.now() - started,
        note: `${json.durationSec ?? "?"}s clone rendered`,
      },
      data: { ...mindsFixture, ...json },
    };
  } catch (err) {
    abort.abort();
    return {
      call: {
        sponsor: "minds",
        actor: ACTOR,
        mode: "fixture",
        ms: Date.now() - started,
        note: `fallback — ${errMessage(err)}`,
      },
      data: mindsFixture,
    };
  }
}

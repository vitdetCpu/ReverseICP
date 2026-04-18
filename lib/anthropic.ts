import Anthropic from "@anthropic-ai/sdk";

export const CLAUDE_MODEL = "claude-sonnet-4-6";

let client: Anthropic | null = null;

export function hasAnthropic(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function getAnthropic(): Anthropic | null {
  if (!hasAnthropic()) return null;
  if (!client) {
    client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return client;
}

export interface ClaudeUsage {
  inputTokens: number;
  outputTokens: number;
}

export async function streamClaudeText(opts: {
  system: string;
  prompt: string;
  onDelta: (text: string) => void;
  onUsage?: (usage: ClaudeUsage) => void;
  maxTokens?: number;
}): Promise<string> {
  const c = getAnthropic();
  if (!c) {
    const canned = `[mock reasoning — set ANTHROPIC_API_KEY for real streams]`;
    opts.onDelta(canned);
    return canned;
  }
  const stream = c.messages.stream({
    model: CLAUDE_MODEL,
    max_tokens: opts.maxTokens ?? 512,
    system: opts.system,
    messages: [{ role: "user", content: opts.prompt }],
  });
  let full = "";
  stream.on("text", (text: string) => {
    full += text;
    opts.onDelta(text);
  });
  const final = await stream.finalMessage();
  if (opts.onUsage && final.usage) {
    opts.onUsage({
      inputTokens: final.usage.input_tokens ?? 0,
      outputTokens: final.usage.output_tokens ?? 0,
    });
  }
  return full;
}

export function extractTaggedJSON<T>(text: string, tag: string): T | null {
  const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i");
  const m = text.match(re);
  if (!m) return null;
  const raw = m[1].trim().replace(/^```json\s*|\s*```$/g, "");
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

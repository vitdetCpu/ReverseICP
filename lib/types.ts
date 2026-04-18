export type AgentId = "scout" | "hunter" | "qualifier" | "cloner" | "amplifier";

export type AgentStatus = "idle" | "running" | "completed" | "error" | "awaiting_approval";

export type SponsorId = "apify" | "minds" | "kalibr";

export type SponsorCallMode = "real" | "fixture";

export interface AgentMeta {
  id: AgentId;
  title: string;
  summary: string;
  sponsors: SponsorId[];
}

export interface ICP {
  industry: string;
  companySize: string;
  painPoints: string[];
  buyingTriggers: string[];
  personas: { title: string; goals: string[] }[];
}

export interface Prospect {
  id: string;
  name: string;
  title: string;
  company: string;
  companyDomain: string;
  linkedinUrl: string;
  bio: string;
}

export interface ScoredProspect extends Prospect {
  score: number;
  reasoning: string;
}

export interface OutboundMessage {
  prospectId: string;
  script: string;
  videoUrl?: string;
  audioUrl?: string;
}

export interface AdVariant {
  headline: string;
  body: string;
  cta: string;
  angle: string;
}

export interface Campaign {
  id: string;
  name: string;
  platform: "meta";
  budgetDailyUsd: number;
  status: "draft" | "live";
  audienceSize: number;
  creativeUrls: string[];
  adVariants?: AdVariant[];
}

export interface SponsorCall {
  sponsor: SponsorId;
  actor: string;
  mode: SponsorCallMode;
  ms: number;
  note?: string;
}

export type RunEvent =
  | { type: "run_started"; url: string; ts: number }
  | {
      type: "agent_status";
      agentId: AgentId;
      status: AgentStatus;
      ts: number;
      message?: string;
    }
  | { type: "agent_reasoning"; agentId: AgentId; delta: string; ts: number }
  | {
      type: "agent_output";
      agentId: AgentId;
      output: unknown;
      ts: number;
    }
  | {
      type: "funnel_update";
      metric: "prospects" | "qualified" | "sent" | "reach";
      value: number;
      ts: number;
    }
  | {
      type: "sponsor_call";
      agentId: AgentId;
      call: SponsorCall;
      ts: number;
    }
  | {
      type: "approval_required";
      agentId: AgentId;
      payload: unknown;
      ts: number;
    }
  | { type: "approval_result"; agentId: AgentId; approved: boolean; ts: number }
  | {
      type: "claude_usage";
      agentId: AgentId;
      goal: string;
      model: string;
      inputTokens: number;
      outputTokens: number;
      ts: number;
    }
  | {
      type: "email_delivered";
      prospectId: string;
      to: string;
      messageId: string;
      ts: number;
    }
  | { type: "run_complete"; ts: number }
  | { type: "run_error"; message: string; ts: number };

export interface RunState {
  id: string;
  url: string;
  outboundLimit: number;
  startedAt: number;
  completedAt?: number;
  status: "running" | "completed" | "error" | "awaiting_approval";
  events: RunEvent[];
  scout?: { icp: ICP; summary: string };
  hunter?: { prospects: Prospect[] };
  qualifier?: { scored: ScoredProspect[] };
  cloner?: { messages: OutboundMessage[] };
  amplifier?: { campaign: Campaign };
  sponsorCalls: SponsorCall[];
}

export const AGENT_META: Record<AgentId, AgentMeta> = {
  scout: {
    id: "scout",
    title: "Scout",
    summary: "Scrapes the site and infers your ICP from signals.",
    sponsors: ["apify", "kalibr"],
  },
  hunter: {
    id: "hunter",
    title: "Hunter",
    summary: "Finds matching prospects on LinkedIn.",
    sponsors: ["apify"],
  },
  qualifier: {
    id: "qualifier",
    title: "Qualifier",
    summary: "Scores leads against ICP with reasoning.",
    sponsors: ["kalibr"],
  },
  cloner: {
    id: "cloner",
    title: "Cloner",
    summary: "Generates personalized outbound via an AI clone.",
    sponsors: ["minds", "kalibr"],
  },
  amplifier: {
    id: "amplifier",
    title: "Amplifier",
    summary: "Drafts Meta ad variants tuned to the ICP.",
    sponsors: ["kalibr"],
  },
};

export const AGENT_ORDER: AgentId[] = [
  "scout",
  "hunter",
  "qualifier",
  "cloner",
  "amplifier",
];

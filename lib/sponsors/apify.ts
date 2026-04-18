import { ApifyClient } from "apify-client";
import icpFixture from "../fixtures/apify-icp.json";
import prospectsFixture from "../fixtures/apify-prospects.json";
import type { ICP, Prospect, SponsorCall } from "../types";
import { errMessage, withTimeout } from "./utils";

export interface ApifyScrapeResult {
  call: SponsorCall;
  data: typeof icpFixture;
}

export interface ApifyProspectsResult {
  call: SponsorCall;
  data: Prospect[];
}

const SCRAPE_ACTOR = "apify/website-content-crawler";
const PROSPECTS_ACTOR = "harvestapi/linkedin-profile-search";

const SCRAPE_TIMEOUT_MS = 45_000;
const PROSPECTS_TIMEOUT_MS = 90_000;

let client: ApifyClient | null = null;
function getClient(): ApifyClient | null {
  if (!process.env.APIFY_TOKEN) return null;
  if (!client) client = new ApifyClient({ token: process.env.APIFY_TOKEN });
  return client;
}

export async function apifyScrapeSite(
  url: string
): Promise<ApifyScrapeResult> {
  const started = Date.now();
  const c = getClient();
  if (c) {
    try {
      const run = await withTimeout(
        c.actor(SCRAPE_ACTOR).call({
          startUrls: [{ url }],
          maxCrawlDepth: 1,
          maxCrawlPages: 5,
          crawlerType: "cheerio",
          proxyConfiguration: { useApifyProxy: true },
        }),
        SCRAPE_TIMEOUT_MS
      );
      const { items } = await c.dataset(run.defaultDatasetId).listItems({
        limit: 10,
      });
      const real = normalizeScrape(url, items as Array<Record<string, unknown>>);
      return {
        call: {
          sponsor: "apify",
          actor: SCRAPE_ACTOR,
          mode: "real",
          ms: Date.now() - started,
          note: `crawled ${items.length} pages`,
        },
        data: real,
      };
    } catch (err) {
      return {
        call: {
          sponsor: "apify",
          actor: SCRAPE_ACTOR,
          mode: "fixture",
          ms: Date.now() - started,
          note: `fallback — ${errMessage(err)}`,
        },
        data: { ...icpFixture, url },
      };
    }
  }
  return {
    call: {
      sponsor: "apify",
      actor: SCRAPE_ACTOR,
      mode: "fixture",
      ms: Date.now() - started,
      note: "no APIFY_TOKEN — fixture",
    },
    data: { ...icpFixture, url },
  };
}

export async function apifyFindProspects(
  icp: ICP,
  opts: { maxResults?: number; sourceUrl?: string } = {}
): Promise<ApifyProspectsResult> {
  const { maxResults = 15, sourceUrl } = opts;
  const started = Date.now();
  const c = getClient();
  if (!c) return fixtureProspects(started, "no APIFY_TOKEN — fixture");

  // Clean persona titles — strip slashes/pipes/ampersands and any text after
  // them (harvestapi treats those literally and tanks recall). Result: from
  // "RevOps / GTM Ops Lead" → "RevOps".
  const cleanTitles = Array.from(
    new Set(
      icp.personas
        .map((p) => p.title)
        .filter(Boolean)
        .map((t) => t.split(/[\/|&,]/)[0].trim())
        .filter(Boolean)
    )
  );
  const searchQuery =
    cleanTitles[0] ?? icp.industry?.split(/[\/|&,]/)[0].trim() ?? "Revenue Operations";
  // Pull a larger pool so self-company filtering + qualifier threshold still
  // leave us with a healthy demo set.
  const fetchCount = Math.min(40, maxResults + 15);

  try {
    const run = await withTimeout(
      c.actor(PROSPECTS_ACTOR).call({
        searchQuery,
        currentJobTitles: cleanTitles.slice(0, 5),
        profileScraperMode: "Short",
        startPage: 1,
        takePages: 1,
        maxItems: fetchCount,
      }),
      PROSPECTS_TIMEOUT_MS
    );
    const { items } = await c.dataset(run.defaultDatasetId).listItems({
      limit: fetchCount,
    });
    const raw = normalizeProspects(items as Array<Record<string, unknown>>);
    const selfCompany = extractCompanyFromUrl(sourceUrl);
    const filtered = selfCompany
      ? raw.filter((p) => !isSelfCompany(p.company, selfCompany))
      : raw;
    const prospects = filtered
      .slice(0, maxResults)
      .map((p, i) => ({ ...p, id: `p${i + 1}` }));
    const dropped = raw.length - filtered.length;
    if (prospects.length > 0) {
      const dropNote = dropped > 0 ? ` · dropped ${dropped} self-company` : "";
      return {
        call: {
          sponsor: "apify",
          actor: PROSPECTS_ACTOR,
          mode: "real",
          ms: Date.now() - started,
          note: `${prospects.length} LinkedIn profiles for "${searchQuery}"${dropNote}`,
        },
        data: prospects,
      };
    }
    return fixtureProspects(started, `empty actor result for "${searchQuery}"`);
  } catch (err) {
    return fixtureProspects(started, `fallback — ${errMessage(err)}`);
  }
}

function extractCompanyFromUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.startsWith("http") ? url : `https://${url}`);
    const host = u.hostname.replace(/^www\./, "");
    const root = host.split(".")[0];
    return root && root.length > 1 ? root.toLowerCase() : null;
  } catch {
    return null;
  }
}

function isSelfCompany(
  prospectCompany: string,
  selfCompanyRoot: string
): boolean {
  if (!prospectCompany) return false;
  const p = prospectCompany.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const s = selfCompanyRoot.toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (!p || !s) return false;
  // exact match OR prospect company starts with self (e.g. "Clay Labs" matches "clay")
  return p === s || p.startsWith(s);
}

function fixtureProspects(started: number, note: string): ApifyProspectsResult {
  return {
    call: {
      sponsor: "apify",
      actor: PROSPECTS_ACTOR,
      mode: "fixture",
      ms: Date.now() - started,
      note,
    },
    data: prospectsFixture as Prospect[],
  };
}

function asString(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function normalizeScrape(
  url: string,
  items: Array<Record<string, unknown>>
): typeof icpFixture {
  if (items.length === 0) return { ...icpFixture, url };
  const first = items[0];
  const title = asString(first.metadata && (first.metadata as Record<string, unknown>).title, icpFixture.title);
  const description = asString(
    first.metadata && (first.metadata as Record<string, unknown>).description,
    icpFixture.meta.description
  );
  const snippets = items
    .slice(0, 4)
    .map((it) => asString(it.text).slice(0, 220))
    .filter((s) => s.length > 0);
  return {
    ...icpFixture,
    url,
    title,
    meta: { ...icpFixture.meta, description },
    pages: snippets.length
      ? [
          {
            path: "/",
            heading: title,
            subheading: description,
            ctas: icpFixture.pages[0]?.ctas ?? [],
          },
          { path: "/customers", snippets },
        ]
      : icpFixture.pages,
  };
}

function normalizeProspects(
  items: Array<Record<string, unknown>>
): Prospect[] {
  return items
    .slice(0, 15)
    .map((it, i): Prospect => {
      const first = asString(it.firstName);
      const last = asString(it.lastName);
      const name =
        [first, last].filter(Boolean).join(" ") ||
        asString(it.name ?? it.fullName, "Unknown");
      const positions = (it.currentPositions ?? it.currentPosition) as
        | Array<Record<string, unknown>>
        | undefined;
      const current = Array.isArray(positions) ? positions[0] : undefined;
      const title = asString(
        current?.title ?? it.headline ?? current?.position,
        "Unknown title"
      );
      const company = asString(
        current?.companyName ?? current?.company ?? it.companyName,
        "Unknown"
      );
      const linkedinUrl = asString(
        it.linkedinUrl ?? it.profileUrl ?? it.url,
        ""
      );
      const bio =
        asString(it.summary ?? it.about ?? current?.description, "").slice(
          0,
          240
        ) || `${title} at ${company}`;
      return {
        id: `p${i + 1}`,
        name,
        title,
        company,
        companyDomain: "",
        linkedinUrl,
        bio,
      };
    })
    .filter((p) => p.name !== "Unknown" && p.linkedinUrl);
}

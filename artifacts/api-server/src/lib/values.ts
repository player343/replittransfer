import dataset from "../data/mm2-values.json" with { type: "json" };
import { logger } from "./logger";
import { scrapeAll, type ScrapeResult } from "./scraper";

export type Trend = "rising" | "falling" | "stable";

export interface Item {
  name: string;
  type: string;
  tier: string;
  value: number;
  demand: number;
  trend: Trend;
  rarity: string;
  imageUrl?: string;
  aliases?: string[];
  stability?: string;
  origin?: string;
  lastChange?: string;
  rangeLow?: number;
  rangeHigh?: number;
  flippability?: string;
  sourceUrl?: string;
  contains?: string[];
}

export interface Dataset {
  lastUpdated: string;
  source: string;
  currencyUnit: string;
  items: Item[];
  perCategory?: Record<string, number>;
  errors?: { slug: string; error: string }[];
  isLive?: boolean;
}

let current: Dataset = {
  ...(dataset as unknown as Dataset),
  isLive: false,
};

let lastScrapeAttempt = 0;

export function getDataset(): Dataset {
  return current;
}

export function getAllItems(): Item[] {
  return current.items;
}

export function isLive(): boolean {
  return current.isLive === true;
}

export function lastScrapeAttemptTime(): number {
  return lastScrapeAttempt;
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function searchTokens(item: Item): string[] {
  const tokens = [normalize(item.name)];
  if (item.aliases) {
    for (const a of item.aliases) tokens.push(normalize(a));
  }
  return tokens.filter((t) => t.length > 0);
}

const TIER_PREFIX_ALIASES: Record<string, string> = {
  c: "chroma",
  ch: "chroma",
  chr: "chroma",
  chrom: "chroma",
  chroma: "chroma",
  v: "vintage",
  vint: "vintage",
  vintage: "vintage",
  a: "ancient",
  anc: "ancient",
  ancient: "ancient",
  u: "unique",
  uni: "unique",
  unique: "unique",
  g: "godly",
  god: "godly",
  godly: "godly",
};

function expandQueries(query: string): string[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const variants: string[] = [];

  const firstSpace = trimmed.search(/\s/);
  if (firstSpace > 0) {
    const head = trimmed.slice(0, firstSpace).toLowerCase();
    const rest = trimmed.slice(firstSpace + 1).trim();
    const expanded = TIER_PREFIX_ALIASES[head];
    if (expanded && rest) {
      variants.push(`${expanded} ${rest}`);
    }
  } else {
    const head = trimmed.toLowerCase();
    const expanded = TIER_PREFIX_ALIASES[head];
    if (expanded) variants.push(expanded);
  }

  if (!variants.includes(trimmed)) variants.push(trimmed);
  return variants;
}

function findItemInternal(query: string): Item | null {
  const q = normalize(query);
  if (!q) return null;
  const items = current.items;

  for (const item of items) {
    if (searchTokens(item).some((t) => t === q)) return item;
  }
  for (const item of items) {
    if (searchTokens(item).some((t) => t.startsWith(q))) return item;
  }
  for (const item of items) {
    if (searchTokens(item).some((t) => t.includes(q))) return item;
  }

  let best: { item: Item; score: number } | null = null;
  for (const item of items) {
    for (const tok of searchTokens(item)) {
      const score = similarity(q, tok);
      if (score >= 0.6 && (!best || score > best.score)) {
        best = { item, score };
      }
    }
  }
  return best ? best.item : null;
}

export function findItem(query: string): Item | null {
  if (!query) return null;
  for (const variant of expandQueries(query)) {
    const found = findItemInternal(variant);
    if (found) return found;
  }
  return null;
}

export function searchItems(query: string, limit = 10): Item[] {
  if (!query) return current.items.slice(0, limit);
  const seen = new Set<string>();
  const results: Item[] = [];
  for (const variant of expandQueries(query)) {
    const q = normalize(variant);
    if (!q) continue;
    for (const item of current.items) {
      if (seen.has(item.name)) continue;
      if (searchTokens(item).some((t) => t.includes(q))) {
        seen.add(item.name);
        results.push(item);
      }
    }
  }
  results.sort((a, b) => b.value - a.value);
  return results.slice(0, limit);
}

export function listByTier(tier: string): Item[] {
  const t = tier.toLowerCase();
  return current.items
    .filter((i) => i.tier.toLowerCase() === t)
    .sort((a, b) => b.value - a.value);
}

export function tiers(): string[] {
  return Array.from(new Set(current.items.map((i) => i.tier)));
}

function similarity(a: string, b: string): number {
  const longer = a.length >= b.length ? a : b;
  const shorter = a.length >= b.length ? b : a;
  if (longer.length === 0) return 1.0;
  const distance = editDistance(longer, shorter);
  return (longer.length - distance) / longer.length;
}

function editDistance(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = 0; i <= a.length; i++) dp[i]![0] = i;
  for (let j = 0; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost,
      );
    }
  }
  return dp[a.length]![b.length]!;
}

export interface RefreshOutcome {
  ok: boolean;
  itemCount: number;
  errors: { slug: string; error: string }[];
  perCategory: Record<string, number>;
  message: string;
}

let refreshInFlight: Promise<RefreshOutcome> | null = null;

export async function refreshFromScrape(): Promise<RefreshOutcome> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async (): Promise<RefreshOutcome> => {
    lastScrapeAttempt = Date.now();
    try {
      const result: ScrapeResult = await scrapeAll();
      if (result.items.length === 0) {
        return {
          ok: false,
          itemCount: 0,
          errors: result.errors,
          perCategory: result.perCategory,
          message: "Scrape returned 0 items — keeping previous dataset.",
        };
      }
      current = {
        lastUpdated: result.scrapedAt,
        source: `Scraped from ${result.sourceBase}`,
        currencyUnit: "value",
        items: result.items,
        perCategory: result.perCategory,
        errors: result.errors,
        isLive: true,
      };
      logger.info(
        {
          itemCount: result.items.length,
          categories: Object.keys(result.perCategory).length,
          errors: result.errors.length,
        },
        "Live dataset refreshed",
      );
      return {
        ok: true,
        itemCount: result.items.length,
        errors: result.errors,
        perCategory: result.perCategory,
        message: `Updated to ${result.items.length} items from supremevalues.com`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ err: msg }, "Refresh failed");
      return {
        ok: false,
        itemCount: current.items.length,
        errors: [{ slug: "all", error: msg }],
        perCategory: {},
        message: `Refresh failed: ${msg}`,
      };
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function refreshFromUrl(url: string): Promise<Dataset> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch dataset: HTTP ${res.status}`);
  const json = (await res.json()) as Dataset;
  if (!json.items || !Array.isArray(json.items)) {
    throw new Error("Invalid dataset shape: missing items[]");
  }
  current = { ...json, isLive: true };
  logger.info({ itemCount: json.items.length, url }, "Refreshed from URL");
  return current;
}

import dataset from "../data/mm2-values.json" with { type: "json" };
import { logger } from "./logger";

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
}

export interface Dataset {
  lastUpdated: string;
  source: string;
  currencyUnit: string;
  items: Item[];
}

let current: Dataset = dataset as unknown as Dataset;

export function getDataset(): Dataset {
  return current;
}

export function getAllItems(): Item[] {
  return current.items;
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function findItem(query: string): Item | null {
  if (!query) return null;
  const q = normalize(query);
  const items = current.items;

  const exact = items.find((i) => normalize(i.name) === q);
  if (exact) return exact;

  const startsWith = items.find((i) => normalize(i.name).startsWith(q));
  if (startsWith) return startsWith;

  const contains = items.find((i) => normalize(i.name).includes(q));
  if (contains) return contains;

  let best: { item: Item; score: number } | null = null;
  for (const item of items) {
    const score = similarity(q, normalize(item.name));
    if (score >= 0.55 && (!best || score > best.score)) {
      best = { item, score };
    }
  }
  return best ? best.item : null;
}

export function searchItems(query: string, limit = 10): Item[] {
  if (!query) return current.items.slice(0, limit);
  const q = normalize(query);
  return current.items
    .filter((i) => normalize(i.name).includes(q))
    .slice(0, limit);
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

export async function refreshFromUrl(url: string): Promise<Dataset> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch dataset: HTTP ${res.status}`);
  }
  const json = (await res.json()) as Dataset;
  if (!json.items || !Array.isArray(json.items)) {
    throw new Error("Invalid dataset shape: missing items[]");
  }
  current = json;
  logger.info(
    { itemCount: json.items.length, url },
    "Refreshed values dataset",
  );
  return current;
}

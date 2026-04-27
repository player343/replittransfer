import { logger } from "./logger";
import type { Item, Trend } from "./values";

const BASE_URL = "https://supremevalues.com";
const USER_AGENT =
  "Mozilla/5.0 (compatible; MM2ValueBot/1.0; Discord bot for community use)";

interface CategoryConfig {
  slug: string;
  tier: string;
  defaultType: "Knife" | "Gun" | "Pet" | "Mixed" | "Set" | "Misc";
  rarityLabel: string;
}

const CATEGORIES: CategoryConfig[] = [
  { slug: "chromas", tier: "Chroma", defaultType: "Mixed", rarityLabel: "Chroma" },
  { slug: "ancients", tier: "Ancient", defaultType: "Mixed", rarityLabel: "Ancient" },
  { slug: "vintages", tier: "Vintage", defaultType: "Mixed", rarityLabel: "Vintage" },
  { slug: "godlies", tier: "Godly", defaultType: "Mixed", rarityLabel: "Godly" },
  { slug: "uniques", tier: "Unique", defaultType: "Mixed", rarityLabel: "Unique" },
  // "evos" page on supremevalues lists EXP requirements, not values — skipped intentionally.
  { slug: "sets", tier: "Set", defaultType: "Set", rarityLabel: "Set" },
  { slug: "legendaries", tier: "Legendary", defaultType: "Mixed", rarityLabel: "Legendary" },
  { slug: "rares", tier: "Rare", defaultType: "Mixed", rarityLabel: "Rare" },
  { slug: "uncommons", tier: "Uncommon", defaultType: "Mixed", rarityLabel: "Uncommon" },
  { slug: "commons", tier: "Common", defaultType: "Mixed", rarityLabel: "Common" },
  { slug: "pets", tier: "Pet", defaultType: "Pet", rarityLabel: "Pet" },
  { slug: "misc", tier: "Misc", defaultType: "Misc", rarityLabel: "Miscellaneous" },
];

function decode(s: string): string {
  return s
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function normalize(rowHtml: string): string {
  let t = rowHtml.replace(/<[^>]+>/g, "|").replace(/\s+/g, " ");
  let prev: string;
  do {
    prev = t;
    t = t.replace(/\|\s*\|/g, "|");
  } while (t !== prev);
  return decode(t.trim());
}

function num(s: string | null | undefined): number | null {
  if (!s || s === "N/A") return null;
  const n = Number(String(s).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function inferType(name: string, defaultType: CategoryConfig["defaultType"]): string {
  if (defaultType === "Pet") return "Pet";
  if (defaultType === "Set") return "Set";
  if (defaultType === "Misc") return "Misc";
  const n = name.toLowerCase();
  if (
    /\b(gun|revolver|luger|lugar|blaster|cannon|beam|rifle|pistol|shotgun|flamethrower|launcher|laser|raygun|bow)\b/.test(
      n,
    )
  ) {
    return "Gun";
  }
  return "Knife";
}

function stabilityToTrend(stability: string | null): Trend {
  if (!stability) return "stable";
  const s = stability.toLowerCase();
  if (
    s.includes("rising") ||
    s.includes("doing well") ||
    s.includes("climbing") ||
    s.includes("growing")
  )
    return "rising";
  if (
    s.includes("falling") ||
    s.includes("dropping") ||
    s.includes("declining") ||
    s.includes("crashing") ||
    s.includes("over") ||
    s.includes("dying")
  )
    return "falling";
  return "stable";
}

function rarityNumberToLabel(num: number | null, fallback: string): string {
  if (num == null) return fallback;
  switch (num) {
    case 1:
      return "Common";
    case 2:
      return "Uncommon";
    case 3:
      return "Rare";
    case 4:
      return "Legendary";
    case 5:
      return "Unique";
    case 6:
      return "Godly";
    case 7:
      return "Vintage";
    case 8:
      return "Ancient";
    case 9:
      return "Chroma";
    default:
      return fallback;
  }
}

interface ParsedRow {
  name: string;
  value: number;
  rangeLow: number | null;
  rangeHigh: number | null;
  demand: number | null;
  rarity: number | null;
  stability: string | null;
  origin: string | null;
  lastChange: string | null;
  imageUrl: string | null;
  aliases: string[];
  flippability: string | null;
}

function parseRow(rowHtml: string): ParsedRow | null {
  const text = normalize(rowHtml);
  // Pets/sets/evos rows have `Class - |X|` between the name pipe and `Value -`,
  // and the godlies row has just a space — so allow any chars (incl. pipes) up to 500.
  const nameM = text.match(
    /^\|([^|]{2,60}?)\s*\|.{0,500}?Value\s*-\s*\|([0-9,.]+|N\/A)/,
  );
  if (!nameM) return null;

  const value = num(nameM[2]!);
  if (value == null) return null;
  // skip header / banner rows that have no real name
  if (/^socials/i.test(nameM[1]!.trim())) return null;

  const demM = text.match(/Demand\s*-\s*\|([0-9.]+|N\/A)/i);
  const rarM = text.match(/Rarity\s*-\s*\|([0-9]+|N\/A)/);
  const stabM = text.match(/Stability\s*-\s*\|([^|]+)\|/);
  const origM = text.match(/Origin\s*-\s*\|([^|]+)\|/);
  const rangeM = text.match(
    /Ranged Value\s*-\s*\[\|([0-9,.]+|N\/A)(?:\s*-\s*([0-9,.]+))?\|\]/,
  );
  const lcvM = text.match(/Last Change in Value\s*-\s*\(\|([+\-][0-9,.]+|N\/A)\|\)/);

  const imgM = rowHtml.match(/<img[^>]+class="itemimage"[^>]+src="([^"]+)"/);
  const aliasM = rowHtml.match(/data-aliases='([^']*)'/);
  const flipM = rowHtml.match(/data-flippability='([^']*)'/);

  return {
    name: nameM[1]!.trim(),
    value,
    rangeLow: rangeM ? num(rangeM[1]!) : null,
    rangeHigh: rangeM && rangeM[2] ? num(rangeM[2]) : null,
    demand: demM ? num(demM[1]!) : null,
    rarity: rarM ? num(rarM[1]!) : null,
    stability: stabM ? decode(stabM[1]!).trim() : null,
    origin: origM ? decode(origM[1]!).trim() : null,
    lastChange: lcvM ? lcvM[1]! : null,
    imageUrl: imgM
      ? new URL(imgM[1]!.replace(/^\.\.\//, "/"), BASE_URL).toString()
      : null,
    aliases: aliasM
      ? decode(aliasM[1]!)
          .split(/[,;|]/)
          .map((s) => s.trim())
          .filter((s) => s.length > 0)
      : [],
    flippability: flipM ? decode(flipM[1]!) : null,
  };
}

async function fetchCategory(cat: CategoryConfig): Promise<Item[]> {
  const url = `${BASE_URL}/mm2/${cat.slug}`;
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  const html = await res.text();
  const trs = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1]!);

  const items: Item[] = [];
  for (const tr of trs) {
    const r = parseRow(tr);
    if (!r) continue;
    items.push({
      name: r.name,
      type: inferType(r.name, cat.defaultType),
      tier: cat.tier,
      value: r.value,
      demand: r.demand ?? 0,
      trend: stabilityToTrend(r.stability),
      rarity: rarityNumberToLabel(r.rarity, cat.rarityLabel),
      imageUrl: r.imageUrl ?? undefined,
      aliases: r.aliases,
      stability: r.stability ?? undefined,
      origin: r.origin ?? undefined,
      lastChange: r.lastChange ?? undefined,
      rangeLow: r.rangeLow ?? undefined,
      rangeHigh: r.rangeHigh ?? undefined,
      flippability: r.flippability ?? undefined,
      sourceUrl: url,
    });
  }
  return items;
}

export interface ScrapeResult {
  items: Item[];
  scrapedAt: string;
  sourceBase: string;
  perCategory: Record<string, number>;
  errors: { slug: string; error: string }[];
}

export async function scrapeAll(): Promise<ScrapeResult> {
  const all: Item[] = [];
  const perCategory: Record<string, number> = {};
  const errors: { slug: string; error: string }[] = [];

  for (const cat of CATEGORIES) {
    try {
      const items = await fetchCategory(cat);
      all.push(...items);
      perCategory[cat.slug] = items.length;
      logger.info(
        { slug: cat.slug, count: items.length },
        "Scraped category",
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push({ slug: cat.slug, error: msg });
      perCategory[cat.slug] = 0;
      logger.warn({ slug: cat.slug, err: msg }, "Failed to scrape category");
    }
    // be polite — small delay between requests
    await new Promise((r) => setTimeout(r, 250));
  }

  return {
    items: all,
    scrapedAt: new Date().toISOString(),
    sourceBase: BASE_URL,
    perCategory,
    errors,
  };
}

import { EmbedBuilder, type ColorResolvable } from "discord.js";
import type { Item } from "../lib/values";
import type { TradeResult, SideTotals } from "../lib/calculator";

const TIER_COLORS: Record<string, ColorResolvable> = {
  Chroma: 0xff4dd2,
  Ancient: 0x9b59b6,
  Vintage: 0xe67e22,
  Unique: 0x1abc9c,
  Godly: 0xf1c40f,
  Legendary: 0x3498db,
  Pet: 0x2ecc71,
  Set: 0xe91e63,
  Evo: 0x00bcd4,
  Rare: 0x607d8b,
  Uncommon: 0x9e9e9e,
  Common: 0x795548,
  Misc: 0x95a5a6,
};

const TREND_ICON = {
  rising: "▲",
  falling: "▼",
  stable: "▬",
} as const;

function demandBar(demand: number): string {
  const filled = Math.max(0, Math.min(10, Math.round(demand)));
  return "█".repeat(filled) + "░".repeat(10 - filled) + ` ${filled}/10`;
}

function fmt(n: number): string {
  return n.toLocaleString("en-US");
}

export function buildItemEmbed(item: Item): EmbedBuilder {
  const color = TIER_COLORS[item.tier] ?? 0x95a5a6;
  const valueStr =
    item.rangeLow != null && item.rangeHigh != null && item.rangeHigh !== item.rangeLow
      ? `\`${fmt(item.value)}\`  _(range ${fmt(item.rangeLow)} – ${fmt(item.rangeHigh)})_`
      : `\`${fmt(item.value)}\``;

  const trendStr = item.stability
    ? `${TREND_ICON[item.trend]} ${item.stability}`
    : `${TREND_ICON[item.trend]} ${item.trend}`;

  const embed = new EmbedBuilder()
    .setTitle(item.name)
    .setColor(color)
    .setDescription(`**${item.rarity}** • ${item.type}${item.tier ? ` • ${item.tier}` : ""}`)
    .addFields(
      { name: "Value", value: valueStr, inline: true },
      { name: "Trend", value: trendStr, inline: true },
      {
        name: "Last Change",
        value: item.lastChange ? `\`${item.lastChange}\`` : "—",
        inline: true,
      },
      { name: "Demand", value: `\`${demandBar(item.demand)}\`` },
    );

  const meta: string[] = [];
  if (item.origin) meta.push(`**Origin:** ${item.origin}`);
  if (item.flippability) meta.push(`**Flippability:** ${item.flippability}`);
  if (meta.length) embed.addFields({ name: "Details", value: meta.join("\n") });

  if (item.imageUrl) embed.setThumbnail(item.imageUrl);

  embed
    .setFooter({ text: "MM2 Value Bot • data: supremevalues.com" })
    .setTimestamp(new Date());

  return embed;
}

export function buildNotFoundEmbed(query: string): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0xe74c3c)
    .setTitle("Item not found")
    .setDescription(
      `Could not find an item matching **${query}**.\nTry \`.search ${query}\` or \`.list godly\`.`,
    );
}

function sideField(label: string, side: SideTotals): { name: string; value: string; inline: boolean } {
  const itemList =
    side.items
      .map((i) => `• ${i.name} — \`${fmt(i.value)}\` (D ${i.demand}/10)`)
      .join("\n") || "—";
  const unknown =
    side.unknownNames.length > 0
      ? `\n_Unknown: ${side.unknownNames.join(", ")}_`
      : "";
  return {
    name: `${label} • Total \`${fmt(side.totalValue)}\` • Avg Demand ${side.avgDemand.toFixed(1)}/10`,
    value: itemList + unknown,
    inline: false,
  };
}

export function buildCalcEmbed(result: TradeResult): EmbedBuilder {
  const verdictColor: Record<TradeResult["verdict"], number> = {
    WIN: 0x2ecc71,
    OVERPAY: 0x27ae60,
    FAIR: 0xf1c40f,
    LOSS: 0xe74c3c,
  };

  const arrow = result.diff > 0 ? "▲" : result.diff < 0 ? "▼" : "▬";
  const diffStr = `${arrow} ${fmt(Math.abs(result.diff))} (${result.diffPercent.toFixed(1)}%)`;

  return new EmbedBuilder()
    .setColor(verdictColor[result.verdict])
    .setTitle(`Trade Calculator — ${result.fairnessLabel}`)
    .addFields(
      sideField("Your Side", result.left),
      sideField("Their Side", result.right),
      {
        name: "Difference",
        value: `\`${diffStr}\` in favor of **${result.diff >= 0 ? "you" : "them"}**`,
        inline: false,
      },
    )
    .setFooter({ text: "Format: item1 + item2 vs item3 + item4" })
    .setTimestamp(new Date());
}

export function buildListEmbed(tier: string, items: Item[]): EmbedBuilder {
  const color = TIER_COLORS[tier] ?? 0x95a5a6;
  const lines = items
    .slice(0, 25)
    .map(
      (i, idx) =>
        `**${idx + 1}.** ${i.name} — \`${fmt(i.value)}\` ${TREND_ICON[i.trend]} D${i.demand}`,
    )
    .join("\n");

  return new EmbedBuilder()
    .setColor(color)
    .setTitle(`${tier} — ${items.length} items`)
    .setDescription(lines || "_no items_")
    .setFooter({ text: "MM2 Value Bot" });
}

export function buildSearchEmbed(query: string, items: Item[]): EmbedBuilder {
  const lines = items
    .map(
      (i) =>
        `• **${i.name}** (${i.tier}) — \`${fmt(i.value)}\` ${TREND_ICON[i.trend]} D${i.demand}`,
    )
    .join("\n");
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`Search: "${query}"`)
    .setDescription(lines || "_no matches_")
    .setFooter({ text: `${items.length} result(s)` });
}

export function buildHelpEmbed(): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle("MM2 Value Bot — Commands")
    .setDescription(
      [
        "**`.value <item>`** — value, demand, trend, image, origin",
        "**`.demand <item>`** — quick demand lookup",
        "**`.calc <a + b> vs <c + d>`** — trade calculator (win/loss + demand)",
        "**`.search <query>`** — find items by partial name or alias",
        "**`.list <tier>`** — list items by tier (Chroma, Ancient, Vintage, Godly, Unique, Legendary, Pet, Evo, Set, Rare, Uncommon, Common, Misc)",
        "**`.tiers`** — list all tiers",
        "**`.refresh`** — re-scrape supremevalues.com (rate-limited)",
        "**`.status`** — bot data status",
        "**`.help`** — show this menu",
      ].join("\n"),
    )
    .setFooter({ text: "Tip: try `.calc Chroma Seer vs Eternal + Corrupt`" });
}

export function buildStatusEmbed(opts: {
  itemCount: number;
  isLive: boolean;
  source: string;
  lastUpdated: string;
  perCategory?: Record<string, number>;
  errors?: { slug: string; error: string }[];
}): EmbedBuilder {
  const cats = opts.perCategory
    ? Object.entries(opts.perCategory)
        .map(([k, v]) => `${k}: ${v}`)
        .join(" • ")
    : "—";
  const errLine =
    opts.errors && opts.errors.length > 0
      ? opts.errors.map((e) => `${e.slug}: ${e.error}`).join("\n")
      : "none";

  return new EmbedBuilder()
    .setColor(opts.isLive ? 0x2ecc71 : 0xf39c12)
    .setTitle("Dataset Status")
    .addFields(
      { name: "Source", value: opts.source, inline: false },
      { name: "Items", value: String(opts.itemCount), inline: true },
      { name: "Mode", value: opts.isLive ? "🟢 Live (scraped)" : "🟡 Cached fallback", inline: true },
      { name: "Last Updated", value: opts.lastUpdated, inline: true },
      { name: "Per Category", value: cats || "—", inline: false },
      { name: "Errors", value: errLine, inline: false },
    );
}

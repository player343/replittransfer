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
  return new EmbedBuilder()
    .setTitle(item.name)
    .setColor(color)
    .setDescription(`**${item.rarity}** • ${item.type}`)
    .addFields(
      {
        name: "Value",
        value: `\`${fmt(item.value)}\``,
        inline: true,
      },
      {
        name: "Trend",
        value: `${TREND_ICON[item.trend]} ${item.trend}`,
        inline: true,
      },
      {
        name: "Tier",
        value: item.tier,
        inline: true,
      },
      {
        name: "Demand",
        value: `\`${demandBar(item.demand)}\``,
      },
    )
    .setFooter({ text: "MM2 Value Bot • values are community estimates" })
    .setTimestamp(new Date());
}

export function buildNotFoundEmbed(query: string): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0xe74c3c)
    .setTitle("Item not found")
    .setDescription(
      `Could not find an item matching **${query}**.\nTry \`.search ${query}\` or \`.list godly\` to browse.`,
    );
}

function sideField(label: string, side: SideTotals): { name: string; value: string; inline: boolean } {
  const itemList =
    side.items.map((i) => `• ${i.name} — \`${fmt(i.value)}\` (D ${i.demand}/10)`).join("\n") || "—";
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
        "**`.value <item>`** — show value, demand, trend & tier",
        "**`.demand <item>`** — quick demand lookup",
        "**`.calc <a + b> vs <c + d>`** — trade calculator (win/loss + demand)",
        "**`.search <query>`** — find items by partial name",
        "**`.list <tier>`** — list items by tier (Chroma, Ancient, Vintage, Godly, Unique, Legendary, Pet)",
        "**`.tiers`** — list all tiers",
        "**`.help`** — show this menu",
      ].join("\n"),
    )
    .setFooter({ text: "Tip: try `.calc Chroma Seer vs Eternal + Corrupt`" });
}

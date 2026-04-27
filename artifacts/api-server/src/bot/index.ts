import {
  Client,
  Events,
  GatewayIntentBits,
  Partials,
  type Message,
} from "discord.js";
import { logger } from "../lib/logger";
import {
  findItem,
  getDataset,
  isLive,
  lastScrapeAttemptTime,
  listByTier,
  refreshFromScrape,
  searchItems,
  tiers,
} from "../lib/values";
import { calculateTrade } from "../lib/calculator";
import {
  buildCalcEmbed,
  buildHelpEmbed,
  buildItemEmbed,
  buildListEmbed,
  buildNotFoundEmbed,
  buildSearchEmbed,
  buildStatusEmbed,
} from "./embeds";

const PREFIX = ".";
const REFRESH_INTERVAL_MS = 4 * 60 * 60 * 1000;
const REFRESH_COOLDOWN_MS = 5 * 60 * 1000;

let lastUserRefresh = 0;

export function startBot(): void {
  const token = process.env["DISCORD_BOT_TOKEN"];
  if (!token) {
    logger.warn("DISCORD_BOT_TOKEN not set — Discord bot will not start");
    return;
  }

  void initialScrape();
  setInterval(() => {
    void refreshFromScrape().catch((err: unknown) =>
      logger.warn({ err }, "Scheduled refresh failed"),
    );
  }, REFRESH_INTERVAL_MS);

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Channel],
  });

  client.once(Events.ClientReady, (c) => {
    logger.info({ tag: c.user.tag }, "Discord bot ready");
    c.user.setActivity("MM2 trades • .help", { type: 3 });
  });

  client.on(Events.MessageCreate, async (message: Message) => {
    try {
      if (message.author.bot) return;
      if (!message.content.startsWith(PREFIX)) return;

      const raw = message.content.slice(PREFIX.length).trim();
      if (!raw) return;

      const spaceIdx = raw.indexOf(" ");
      const cmd = (spaceIdx === -1 ? raw : raw.slice(0, spaceIdx)).toLowerCase();
      const args = spaceIdx === -1 ? "" : raw.slice(spaceIdx + 1).trim();

      await handleCommand(message, cmd, args);
    } catch (err) {
      logger.error({ err }, "Error handling message");
    }
  });

  client.on(Events.Error, (err) => {
    logger.error({ err }, "Discord client error");
  });

  client
    .login(token)
    .then(() => logger.info("Discord login OK"))
    .catch((err: unknown) => logger.error({ err }, "Discord login failed"));
}

async function initialScrape(): Promise<void> {
  logger.info("Starting initial scrape of supremevalues.com");
  const result = await refreshFromScrape();
  if (!result.ok) {
    logger.warn(
      { errors: result.errors },
      "Initial scrape failed — using cached fallback dataset",
    );
  }
}

async function handleCommand(
  message: Message,
  cmd: string,
  args: string,
): Promise<void> {
  switch (cmd) {
    case "help":
    case "commands": {
      await message.reply({ embeds: [buildHelpEmbed()] });
      return;
    }

    case "value":
    case "v": {
      if (!args) {
        await message.reply("Usage: `.value <item name>`");
        return;
      }
      const item = findItem(args);
      if (!item) {
        await message.reply({ embeds: [buildNotFoundEmbed(args)] });
        return;
      }
      await message.reply({ embeds: [buildItemEmbed(item)] });
      return;
    }

    case "demand":
    case "d": {
      if (!args) {
        await message.reply("Usage: `.demand <item name>`");
        return;
      }
      const item = findItem(args);
      if (!item) {
        await message.reply({ embeds: [buildNotFoundEmbed(args)] });
        return;
      }
      await message.reply(
        `**${item.name}** — Demand: \`${item.demand}/10\` • Stability: ${item.stability ?? item.trend}`,
      );
      return;
    }

    case "calc":
    case "calculator":
    case "c": {
      if (!args || !/(vs|for|->|=>|=|\|)/i.test(args)) {
        await message.reply(
          "Usage: `.calc <items> vs <items>` — example: `.calc Chroma Seer vs Eternal + Corrupt`",
        );
        return;
      }
      const result = calculateTrade(args);
      if (!result) {
        await message.reply("Could not parse trade. Use `vs` between sides.");
        return;
      }
      await message.reply({ embeds: [buildCalcEmbed(result)] });
      return;
    }

    case "search":
    case "s": {
      if (!args) {
        await message.reply("Usage: `.search <query>`");
        return;
      }
      const results = searchItems(args, 15);
      await message.reply({ embeds: [buildSearchEmbed(args, results)] });
      return;
    }

    case "list":
    case "l": {
      if (!args) {
        await message.reply(
          `Usage: \`.list <tier>\` — tiers: ${tiers().join(", ")}`,
        );
        return;
      }
      const matchTier =
        tiers().find((t) => t.toLowerCase() === args.toLowerCase()) ?? args;
      const items = listByTier(matchTier);
      if (items.length === 0) {
        await message.reply(
          `No items in tier **${args}**. Available: ${tiers().join(", ")}`,
        );
        return;
      }
      await message.reply({ embeds: [buildListEmbed(matchTier, items)] });
      return;
    }

    case "tiers": {
      await message.reply(`Available tiers: **${tiers().join(", ")}**`);
      return;
    }

    case "refresh": {
      const since = Date.now() - lastUserRefresh;
      if (since < REFRESH_COOLDOWN_MS) {
        const wait = Math.ceil((REFRESH_COOLDOWN_MS - since) / 1000);
        await message.reply(`Cool down: try again in ${wait}s.`);
        return;
      }
      lastUserRefresh = Date.now();
      await message.reply("Refreshing from supremevalues.com…");
      const result = await refreshFromScrape();
      await message.reply(
        result.ok
          ? `✅ ${result.message}`
          : `⚠️ ${result.message}`,
      );
      return;
    }

    case "status": {
      const ds = getDataset();
      await message.reply({
        embeds: [
          buildStatusEmbed({
            itemCount: ds.items.length,
            isLive: isLive(),
            source: ds.source,
            lastUpdated: ds.lastUpdated,
            perCategory: ds.perCategory,
            errors: ds.errors,
          }),
        ],
      });
      return;
    }

    default:
      return;
  }
}

void lastScrapeAttemptTime;

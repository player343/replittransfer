import {
  ActionRowBuilder,
  Client,
  Events,
  GatewayIntentBits,
  ModalBuilder,
  Partials,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type Interaction,
  type Message,
  type ModalActionRowComponentBuilder,
  type RepliableInteraction,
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
  suggestItems,
  tiers,
} from "../lib/values";
import { calculate } from "../lib/calculator";
import {
  buildCalcEmbed,
  buildHelpEmbed,
  buildItemEmbed,
  buildListComponents,
  buildListEmbed,
  buildNotFoundEmbed,
  buildSearchEmbed,
  buildStatusEmbed,
  LIST_PAGE_SIZE,
} from "./embeds";

const PREFIX = ".";
const REFRESH_INTERVAL_MS = 4 * 60 * 60 * 1000;
const REFRESH_COOLDOWN_MS = 5 * 60 * 1000;

let lastUserRefresh = 0;

function isAdmin(message: Message): boolean {
  if (!message.inGuild()) return false;
  const member = message.member;
  if (!member) return false;
  return member.permissions.has(PermissionFlagsBits.Administrator);
}

async function denyAdmin(message: Message, cmd: string): Promise<void> {
  await message.reply(`🔒 \`.${cmd}\` is restricted to server administrators.`);
}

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

  client.on(Events.InteractionCreate, (interaction: Interaction) => {
    void handleInteraction(interaction).catch((err: unknown) =>
      logger.error({ err }, "Error handling interaction"),
    );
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
        await message.reply({
          embeds: [buildNotFoundEmbed(args, suggestItems(args, 5))],
        });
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
        await message.reply({
          embeds: [buildNotFoundEmbed(args, suggestItems(args, 5))],
        });
        return;
      }
      await message.reply(
        `**${item.name}** — Demand: \`${item.demand}/10\` • Stability: ${item.stability ?? item.trend}`,
      );
      return;
    }

    case "calc":
    case "calculator": {
      if (!args) {
        await message.reply(
          "Usage: `.calc <items>` to total, or `.calc <items> vs <items>` to compare.\nExample: `.calc Chroma Seer + Eternal` or `.calc Chroma Seer vs Eternal + Corrupt`",
        );
        return;
      }
      const result = calculate(args);
      if (!result) {
        await message.reply(
          "Could not parse input. Use `+` between items, `vs` between sides.",
        );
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
      const all = tiers();
      if (all.length === 0) {
        await message.reply("No tiers loaded yet — try again in a moment.");
        return;
      }
      const tier =
        (args && all.find((t) => t.toLowerCase() === args.toLowerCase())) ||
        all[0]!;
      const items = listByTier(tier);
      const totalPages = Math.max(1, Math.ceil(items.length / LIST_PAGE_SIZE));
      await message.reply({
        embeds: [buildListEmbed(tier, items, 0)],
        components: buildListComponents(all, tier, 0, totalPages),
      });
      return;
    }

    case "tiers": {
      await message.reply(`Available tiers: **${tiers().join(", ")}**`);
      return;
    }

    case "refresh": {
      if (!isAdmin(message)) {
        await denyAdmin(message, cmd);
        return;
      }
      const since = Date.now() - lastUserRefresh;
      if (since < REFRESH_COOLDOWN_MS) {
        const wait = Math.ceil((REFRESH_COOLDOWN_MS - since) / 1000);
        await message.reply(`Cool down: try again in ${wait}s.`);
        return;
      }
      lastUserRefresh = Date.now();
      await message.reply("Refreshing values…");
      const result = await refreshFromScrape();
      await message.reply(result.ok ? `✅ ${result.message}` : `⚠️ ${result.message}`);
      return;
    }

    case "status": {
      if (!isAdmin(message)) {
        await denyAdmin(message, cmd);
        return;
      }
      const ds = getDataset();
      await message.reply({
        embeds: [
          buildStatusEmbed({
            itemCount: ds.items.length,
            isLive: isLive(),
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

interface ListState {
  tier: string;
  page: number;
  query: string;
}

function parseListCustomId(customId: string): { action: string; state: ListState } | null {
  const parts = customId.split(":");
  if (parts[0] !== "list" || parts.length < 2) return null;
  const action = parts[1]!;
  const tier = parts[2] ? decodeURIComponent(parts[2]) : "";
  const page = parts[3] ? Number(parts[3]) : 0;
  const query = parts[4] ? decodeURIComponent(parts[4]) : "";
  return { action, state: { tier, page: Number.isFinite(page) ? page : 0, query } };
}

function itemsForState(state: ListState) {
  const base = listByTier(state.tier);
  if (!state.query) return base;
  const q = state.query.toLowerCase();
  return base.filter((i) => {
    if (i.name.toLowerCase().includes(q)) return true;
    if (i.aliases?.some((a) => a.toLowerCase().includes(q))) return true;
    return false;
  });
}

async function renderList(
  interaction: RepliableInteraction,
  state: ListState,
): Promise<void> {
  const all = tiers();
  const items = itemsForState(state);
  const totalPages = Math.max(1, Math.ceil(items.length / LIST_PAGE_SIZE));
  const safePage = Math.min(Math.max(0, state.page), totalPages - 1);

  const payload = {
    embeds: [buildListEmbed(state.tier, items, safePage, state.query || undefined)],
    components: buildListComponents(
      all,
      state.tier,
      safePage,
      totalPages,
      state.query || undefined,
    ),
  };

  if (interaction.deferred || interaction.replied) {
    await interaction.editReply(payload);
    return;
  }
  if (interaction.isMessageComponent()) {
    await interaction.update(payload);
  }
}

async function handleInteraction(interaction: Interaction): Promise<void> {
  if (interaction.isStringSelectMenu() && interaction.customId === "list:tier") {
    const tier = interaction.values[0]!;
    await renderList(interaction, { tier, page: 0, query: "" });
    return;
  }

  if (interaction.isButton() && interaction.customId.startsWith("list:")) {
    const parsed = parseListCustomId(interaction.customId);
    if (!parsed) return;
    const { action, state } = parsed;

    if (action === "prev") {
      await renderList(interaction, { ...state, page: state.page - 1 });
      return;
    }
    if (action === "next") {
      await renderList(interaction, { ...state, page: state.page + 1 });
      return;
    }
    if (action === "clear") {
      await renderList(interaction, { tier: state.tier, page: 0, query: "" });
      return;
    }
    if (action === "search") {
      const modal = new ModalBuilder()
        .setCustomId(`list:searchSubmit:${encodeURIComponent(state.tier)}`)
        .setTitle(`Search ${state.tier}`)
        .addComponents(
          new ActionRowBuilder<ModalActionRowComponentBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("query")
              .setLabel("Filter items by name or alias")
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
              .setMaxLength(64),
          ),
        );
      await interaction.showModal(modal);
      return;
    }
  }

  if (interaction.isModalSubmit() && interaction.customId.startsWith("list:searchSubmit:")) {
    const tier = decodeURIComponent(
      interaction.customId.slice("list:searchSubmit:".length),
    );
    const query = interaction.fields.getTextInputValue("query").trim();
    await interaction.deferUpdate();
    await renderList(interaction, { tier, page: 0, query });
    return;
  }
}

void lastScrapeAttemptTime;

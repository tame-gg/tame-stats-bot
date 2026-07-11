import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
} from "discord.js";
import { tame, type BotTagLookupResult, type PlayerTrustStatus, type TrustSource } from "../api/tame.ts";
import { discordTrustGlyph } from "../embeds/flair.ts";
import { THEME } from "../embeds/theme.ts";
import type { BotCommand } from "./types.ts";

const TRUST_SOURCE_LABELS: Record<TrustSource, string> = {
  coral: "Coral",
  urchin: "Urchin",
  seraph: "Seraph",
  vega: "Vega",
  winstreak: "Winstreak",
  antisniper: "Antisniper",
  celestia: "Celestia",
  astrus: "Astrus",
  manual: "tame.gg",
};

const MAX_PLAYERS = 10;
/** Discord: 5 buttons/row × 5 rows. */
const MAX_APPEAL_BUTTONS = 25;
const BUTTONS_PER_ROW = 5;

function splitPlayers(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ].slice(0, MAX_PLAYERS);
}

function relativeAge(unixSec: number | undefined): string | null {
  if (!unixSec) return null;
  const delta = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (delta < 60) return "~ just now";
  if (delta < 3600) return `~ ${Math.floor(delta / 60)}m ago`;
  if (delta < 86400) return `~ ${Math.floor(delta / 3600)}h ago`;
  if (delta < 86400 * 45) return `~ ${Math.floor(delta / 86400)}d ago`;
  return `~ ${Math.floor(delta / (86400 * 30))}mo ago`;
}

function liveProviders(trust: PlayerTrustStatus): TrustSource[] {
  return (Object.keys(trust.sources) as TrustSource[]).filter(
    (id) => trust.sources[id]?.status !== "disabled",
  );
}

function reasonForSource(
  tag: PlayerTrustStatus["tags"][number],
  source: TrustSource,
): string | undefined {
  return tag.reasonsBySource?.[source] ?? (source === tag.source ? tag.reason : undefined);
}

function formatPlayerBlock(result: BotTagLookupResult, index: number): string {
  if (result.error || !result.ign) {
    return `**${index}.** \`${result.query}\`\n⚠️ ${result.error ?? "lookup failed"}`;
  }

  const header = `**${index}.** **${result.ign}**`;
  const trust = result.trust;
  if (!trust) {
    return `${header}\n• Trust unavailable`;
  }

  const live = liveProviders(trust);
  if (trust.tags.length === 0) {
    const names = live.map((s) => TRUST_SOURCE_LABELS[s]).join(", ") || "providers";
    return `${header}\n**${names}**\n\`• No blacklist tags\``;
  }

  const bySource = new Map<TrustSource, typeof trust.tags>();
  for (const tag of trust.tags) {
    const sources = [tag.source, ...(tag.sources ?? [])];
    for (const source of sources) {
      const list = bySource.get(source) ?? [];
      list.push(tag);
      bySource.set(source, list);
    }
  }

  // Prefer live providers, but always include any source that actually has tags
  // (manual tags must not vanish when upstreams are disabled).
  const orderedSources = [
    ...live,
    ...[...bySource.keys()].filter((s) => !live.includes(s)),
  ];

  const lines: string[] = [header];
  for (const source of orderedSources) {
    const tags = bySource.get(source);
    if (!tags?.length) continue;
    const label = TRUST_SOURCE_LABELS[source] ?? source;
    for (const tag of tags) {
      const sourceReason = reasonForSource(tag, source);
      const reason = sourceReason ? ` - \`${sourceReason}\`` : "";
      const age = relativeAge(tag.addedAt);
      const added = tag.addedBy ? ` · Added by ${tag.addedBy}` : "";
      const meta = age || added ? ` (${[age, added.replace(/^ · /, "")].filter(Boolean).join(" · ")})` : "";
      lines.push(`**${label} Tags:** ${discordTrustGlyph(tag)} ${tag.label}${reason}${meta}`);
    }
  }

  const cleanSources = live.filter((s) => !bySource.has(s));
  if (cleanSources.length > 0) {
    lines.push(`**${cleanSources.map((s) => TRUST_SOURCE_LABELS[s]).join(", ")}**`);
    lines.push("`• No blacklist tags`");
  }

  return lines.join("\n");
}

function overviewEmoji(trust: PlayerTrustStatus | null): string | null {
  if (!trust || trust.tags.length === 0) return null;
  if (trust.summary === "confirmed" || trust.summary === "cheater") return "❗";
  if (trust.summary === "sniper") return "◎";
  if (trust.summary === "caution") return "!";
  return "◆";
}

function buildTagsEmbed(results: BotTagLookupResult[]): EmbedBuilder {
  const flagged = results.filter((r) => (r.trust?.tags.length ?? 0) > 0).length;
  const overview =
    flagged > 0
      ? `Overview: ${overviewEmoji(results.find((r) => (r.trust?.tags.length ?? 0) > 0)?.trust ?? null) ?? "❗"} x${flagged}`
      : "Overview: clean";

  const body = results.map((r, i) => formatPlayerBlock(r, i + 1)).join("\n\n");
  const color =
    flagged > 0 ? 0xe8b84a : THEME.sidebar;

  return new EmbedBuilder()
    .setColor(color)
    .setTitle("Bulk Tags Info")
    .setDescription(body.slice(0, 4000))
    .setFooter({ text: `${results.length} player${results.length === 1 ? "" : "s"} · ${overview}` });
}

/** Link buttons to each player's stats page for appeals (Discord row limits). */
export function buildAppealRows(igns: string[]): ActionRowBuilder<ButtonBuilder>[] {
  const unique = [...new Set(igns.filter(Boolean))].slice(0, MAX_APPEAL_BUTTONS);
  if (unique.length === 0) return [];

  const multi = unique.length > 1;
  const buttons = unique.map((ign) => {
    const label = multi ? `Appeal · ${ign}`.slice(0, 80) : "Appeal";
    return new ButtonBuilder()
      .setLabel(label)
      .setStyle(ButtonStyle.Link)
      .setURL(tame.playerUrl(ign));
  });

  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let i = 0; i < buttons.length; i += BUTTONS_PER_ROW) {
    rows.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons.slice(i, i + BUTTONS_PER_ROW)),
    );
  }
  return rows;
}

async function executeTags(interaction: Parameters<BotCommand["execute"]>[0]): Promise<void> {
  await interaction.deferReply();
  const raw = interaction.options.getString("players", true);
  const players = splitPlayers(raw);
  if (players.length === 0) {
    await interaction.editReply("Provide at least one Minecraft username or UUID.");
    return;
  }

  try {
    const { results } = await tame.tags(players);
    const igns = results.filter((r) => r.ign && !r.error).map((r) => r.ign!);
    await interaction.editReply({
      embeds: [buildTagsEmbed(results)],
      components: buildAppealRows(igns),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "tags lookup failed";
    await interaction.editReply(`Couldn't fetch tags — ${message}`);
  }
}

function buildTagsCommand(name: string, description: string): BotCommand {
  const data = new SlashCommandBuilder()
    .setName(name)
    .setDescription(description)
    .addStringOption((option) =>
      option
        .setName("players")
        .setDescription("One or more IGNs/UUIDs (space or comma separated, max 10)")
        .setRequired(true)
        .setAutocomplete(true),
    );

  const command: BotCommand = {
    data,
    json: data.toJSON(),
    async autocomplete(interaction) {
      const focused = String(interaction.options.getFocused());
      const last = focused.split(/[\s,]+/).pop() ?? focused;
      if (last.length < 2) {
        await interaction.respond([]);
        return;
      }
      const choices = await tame.search(last);
      await interaction.respond(choices.slice(0, 25).map((p) => ({ name: p.ign, value: p.ign })));
    },
    execute: executeTags,
  };
  return command;
}

export const tagsCommand = buildTagsCommand(
  "tags",
  "Look up community blacklist tags across Coral, Urchin, Seraph, and more.",
);
export const blacklistCommand = buildTagsCommand(
  "blacklist",
  "Alias of /tags — look up community blacklist tags.",
);
export const bulktagsCommand = buildTagsCommand(
  "bulktags",
  "Alias of /tags — look up tags for multiple players.",
);

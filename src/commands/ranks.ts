import { EmbedBuilder, SlashCommandBuilder, type APIEmbedField } from "discord.js";
import { tame, type RankIndexGroup, type RankIndexSection } from "../api/tame.ts";
import { THEME, codeBlock, padRight, themeAuthor, themeFooter } from "../embeds/theme.ts";
import type { BotCommand } from "./types.ts";

/** Discord embed field value cap; leave headroom for the code fence. */
const FIELD_VALUE_MAX = 1024;
/** Discord allows 25 fields per embed; keep a few free for safety. */
const FIELDS_PER_EMBED = 20;
const SAMPLE_PLAYERS = 3;

function sectionOf(group: RankIndexGroup): RankIndexSection {
  return group.section === "custom" ? "custom" : "hypixel";
}

function formatGroupLines(groups: RankIndexGroup[]): string[] {
  if (groups.length === 0) return [];
  const countWidth = Math.max(...groups.map((g) => String(g.count).length));
  const labelWidth = Math.min(12, Math.max(...groups.map((g) => g.rank.label.length)));
  return groups.map((group) => {
    const label = padRight(group.rank.label, labelWidth);
    const count = String(group.count).padStart(countWidth);
    const sample = group.players
      .slice(0, SAMPLE_PLAYERS)
      .map((p) => p.ign)
      .join(", ");
    const suffix = group.count > Math.min(group.players.length, SAMPLE_PLAYERS) ? " …" : "";
    const samplePart = sample ? `   ${sample}${suffix}` : "";
    return `${label}  ${count}×${samplePart}`;
  });
}

/** Pack lines into code-block field values under Discord's 1024-char limit. */
function chunkCodeFields(name: string, lines: string[]): APIEmbedField[] {
  if (lines.length === 0) return [];
  const fields: APIEmbedField[] = [];
  let bucket: string[] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    const cont = fields.length > 0 ? " (cont.)" : "";
    fields.push({
      name: `${name}${cont}`,
      value: codeBlock(bucket),
      inline: false,
    });
    bucket = [];
  };

  for (const line of lines) {
    const candidate = codeBlock([...bucket, line]);
    if (bucket.length > 0 && candidate.length > FIELD_VALUE_MAX) {
      flush();
    }
    // Single oversized line — truncate sample names rather than drop the rank.
    if (codeBlock([line]).length > FIELD_VALUE_MAX) {
      const trimmed = line.length > 900 ? `${line.slice(0, 897)}…` : line;
      bucket = [trimmed];
      flush();
      continue;
    }
    bucket.push(line);
  }
  flush();
  return fields;
}

function buildRankFields(hypixel: RankIndexGroup[], custom: RankIndexGroup[]): APIEmbedField[] {
  return [
    ...chunkCodeFields("Hypixel", formatGroupLines(hypixel)),
    ...chunkCodeFields("Custom / Lilith", formatGroupLines(custom)),
  ];
}

/** Split fields across embeds so every rank group is visible. */
function buildRankEmbeds(
  fields: APIEmbedField[],
  description: string,
): EmbedBuilder[] {
  if (fields.length === 0) {
    return [
      new EmbedBuilder()
        .setAuthor(themeAuthor("ranks"))
        .setTitle("Hypixel Rank Index")
        .setURL(tame.siteUrl("/ranks"))
        .setColor(THEME.sidebar)
        .setDescription(description)
        .setFooter(themeFooter("ranks")),
    ];
  }

  const embeds: EmbedBuilder[] = [];
  for (let i = 0; i < fields.length; i += FIELDS_PER_EMBED) {
    const slice = fields.slice(i, i + FIELDS_PER_EMBED);
    const embed = new EmbedBuilder()
      .setColor(THEME.sidebar)
      .addFields(slice)
      .setFooter(themeFooter("ranks"));

    if (i === 0) {
      embed
        .setAuthor(themeAuthor("ranks"))
        .setTitle("Hypixel Rank Index")
        .setURL(tame.siteUrl("/ranks"))
        .setDescription(description);
    } else {
      embed.setAuthor(themeAuthor("ranks")).setTitle("Hypixel Rank Index (cont.)");
    }
    embeds.push(embed);
  }
  return embeds;
}

export const ranksCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("ranks")
    .setDescription("Full Hypixel rank index across the tame.gg tracked roster."),
  json: {} as never,
  async execute(interaction) {
    await interaction.deferReply();

    const index = await tame.ranks();
    if (!index || index.groups.length === 0) {
      const embed = new EmbedBuilder()
        .setAuthor(themeAuthor("ranks"))
        .setTitle("Hypixel Rank Index")
        .setURL(tame.siteUrl("/ranks"))
        .setColor(THEME.sidebar)
        .setDescription(
          [
            "Couldn't load the rank index right now.",
            "",
            `Open **[tame.gg/stats/ranks](${tame.siteUrl("/ranks")})** for the complete, searchable index.`,
          ].join("\n"),
        )
        .setFooter(themeFooter("ranks"));
      await interaction.editReply({ embeds: [embed] });
      return;
    }

    // Preserve API order (Hypixel hierarchy, then custom). Split by section.
    const hypixel = index.groups.filter((g) => sectionOf(g) === "hypixel");
    const custom = index.groups.filter((g) => sectionOf(g) === "custom");

    const description = [
      `*${index.totalRanks.toLocaleString("en-US")} unique rank${index.totalRanks === 1 ? "" : "s"} across ${index.totalPlayers.toLocaleString("en-US")} tracked players.*`,
      `*[Browse on tame.gg](${tame.siteUrl("/ranks")})*`,
    ].join("\n");

    const fields = buildRankFields(hypixel, custom);
    const embeds = buildRankEmbeds(fields, description);
    // Discord allows up to 10 embeds per message.
    await interaction.editReply({ embeds: embeds.slice(0, 10) });
  },
};
ranksCommand.json = ranksCommand.data.toJSON();

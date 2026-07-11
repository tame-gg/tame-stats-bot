import { SlashCommandBuilder } from "discord.js";
import { tame } from "../api/tame.ts";
import { buildAppealRows } from "./tags.ts";
import type { BotCommand } from "./types.ts";

const TAG_CHOICES = [
  { name: "Sniper", value: "sniper" },
  { name: "Confirmed Cheater", value: "confirmed_cheater" },
  { name: "Blatant Cheater", value: "blatant_cheater" },
  { name: "Closet Cheater", value: "closet_cheater" },
  { name: "Caution", value: "caution" },
  { name: "Legit Sniper", value: "legit_sniper" },
  { name: "Possible Sniper", value: "possible_sniper" },
  { name: "Info", value: "info" },
  { name: "Account", value: "account" },
] as const;

export const tagCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("tag")
    .setDescription("Submit a community trust tag for a player.")
    .addSubcommand((sub) =>
      sub
        .setName("add")
        .setDescription("Add a trust tag (goes live immediately).")
        .addStringOption((opt) =>
          opt.setName("player").setDescription("Minecraft IGN or UUID").setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("tag")
            .setDescription("Tag key")
            .setRequired(true)
            .addChoices(...TAG_CHOICES),
        )
        .addStringOption((opt) =>
          opt
            .setName("description")
            .setDescription("Required reason / evidence summary")
            .setRequired(true)
            .setMaxLength(500),
        ),
    ),
  json: {} as never,
  async execute(interaction) {
    if (interaction.options.getSubcommand() !== "add") {
      await interaction.reply({ content: "Unknown subcommand.", ephemeral: true });
      return;
    }

    const player = interaction.options.getString("player", true).trim();
    const tagKey = interaction.options.getString("tag", true);
    const description = interaction.options.getString("description", true);

    await interaction.deferReply({ ephemeral: true });

    try {
      const result = await tame.addTrustTag({
        player,
        tagKey,
        description,
        discordUserId: interaction.user.id,
        discordUsername: interaction.user.username,
      });
      await interaction.editReply({
        content: `Tagged **${result.tag.playerIgn}** as \`${result.tag.tagKey}\` (tame.gg). It is live on their profile now.`,
        components: buildAppealRows([result.tag.playerIgn]),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "submit failed";
      await interaction.editReply(`Couldn't add tag — ${message}`);
    }
  },
};
tagCommand.json = tagCommand.data.toJSON();

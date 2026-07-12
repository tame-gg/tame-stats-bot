import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { tame } from "../api/tame.ts";
import { getLinkForUser, listLinksForUser, switchActiveAccount } from "../db.ts";
import { log } from "../log.ts";
import type { BotCommand } from "./types.ts";

export const switchCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("switch")
    .setDescription("Switch your active linked Minecraft account.")
    .addStringOption((option) =>
      option
        .setName("ign")
        .setDescription("Linked Minecraft username to make active")
        .setRequired(true)
        .setAutocomplete(true),
    ),
  json: {} as never,
  async autocomplete(interaction) {
    const focused = String(interaction.options.getFocused()).toLowerCase();
    const links = listLinksForUser(interaction.user.id);
    const choices = links
      .filter((row) => !focused || row.ign.toLowerCase().includes(focused))
      .slice(0, 25)
      .map((row) => ({ name: row.ign, value: row.ign }));
    await interaction.respond(choices);
  },
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ign = interaction.options.getString("ign", true);
    const links = listLinksForUser(interaction.user.id);
    const target = links.find((row) => row.ign.toLowerCase() === ign.toLowerCase());
    if (!target) {
      await interaction.editReply(
        `**${ign}** isn't linked to you. Use \`/link\` first, or \`/accounts\` to list.`,
      );
      return;
    }

    try {
      await tame.switchDiscordLink(interaction.user.id, target.uuid);
    } catch (err) {
      log.warn({ err, userId: interaction.user.id }, "discord-link switch failed");
      await interaction.editReply("Couldn't switch active account on the server. Try again.");
      return;
    }

    switchActiveAccount(interaction.user.id, target.uuid);
    const active = getLinkForUser(interaction.user.id);
    await interaction.editReply(`Active account is now **${active?.ign ?? target.ign}**.`);
  },
};
switchCommand.json = switchCommand.data.toJSON();

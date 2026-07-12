import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { tame } from "../api/tame.ts";
import { deleteLink, deleteLinkByIgn, getLinkForUser, listLinksForUser } from "../db.ts";
import { log } from "../log.ts";
import type { BotCommand } from "./types.ts";

export const unlinkCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("unlink")
    .setDescription("Unlink a Minecraft account (or all if no IGN given).")
    .addStringOption((option) =>
      option
        .setName("ign")
        .setDescription("Minecraft username to unlink (omit to unlink all)")
        .setRequired(false)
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
    const ign = interaction.options.getString("ign");

    if (ign) {
      const removed = deleteLinkByIgn(interaction.user.id, ign);
      if (!removed) {
        await interaction.editReply(`You don't have **${ign}** linked. Use \`/accounts\` to list.`);
        return;
      }
      try {
        await tame.removeDiscordLink(interaction.user.id, removed.uuid);
      } catch (err) {
        log.warn({ err, userId: interaction.user.id }, "discord-link mirror delete failed");
      }
      const active = getLinkForUser(interaction.user.id);
      const tail = active ? ` Active is now **${active.ign}**.` : "";
      await interaction.editReply(`Unlinked **${removed.ign}**.${tail}`);
      return;
    }

    const had = listLinksForUser(interaction.user.id).length > 0;
    deleteLink(interaction.user.id);
    try {
      await tame.removeDiscordLink(interaction.user.id);
    } catch (err) {
      log.warn({ err, userId: interaction.user.id }, "discord-link mirror delete failed");
    }

    await interaction.editReply(
      had ? "All linked accounts cleared." : "You didn't have a linked IGN.",
    );
  },
};
unlinkCommand.json = unlinkCommand.data.toJSON();

import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { getActiveAccount, getLinkForUser, listLinksForUser } from "../db.ts";
import type { BotCommand } from "./types.ts";

export const accountsCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("accounts")
    .setDescription("List your linked Minecraft accounts and which is active."),
  json: {} as never,
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const links = listLinksForUser(interaction.user.id);
    if (links.length === 0) {
      await interaction.editReply(
        "No linked accounts. Run `/link <ign>` after setting Discord in Hypixel `/socials`.",
      );
      return;
    }

    const active = getLinkForUser(interaction.user.id);
    const activeUuid = getActiveAccount(interaction.user.id)?.uuid ?? active?.uuid;
    const lines = links.map((row, i) => {
      const marker = row.uuid === activeUuid ? " ← active" : "";
      return `${i + 1}. **${row.ign}** (\`${row.uuid}\`)${marker}`;
    });
    await interaction.editReply(
      `Your linked accounts (${links.length}):\n${lines.join("\n")}\n\n` +
        `Use \`/switch <ign>\` to change active, \`/unlink <ign>\` to remove one.`,
    );
  },
};
accountsCommand.json = accountsCommand.data.toJSON();

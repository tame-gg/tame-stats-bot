import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { tame, TameApiError } from "../api/tame.ts";
import { getLinkForUser, listLinksForUser, upsertLink } from "../db.ts";
import { log } from "../log.ts";
import type { BotCommand } from "./types.ts";

/**
 * Strip leading `@` and surrounding whitespace, then lowercase. Hypixel
 * stores socials as the user typed them, so we tolerate "@asianrizz",
 * "AsianRizz", " asianrizz ", etc.
 */
function normalizeDiscordHandle(raw: string): string {
  return raw.replace(/^@+/, "").trim().toLowerCase();
}

export const linkCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("link")
    .setDescription("Link a Minecraft IGN to your Discord (verified via Hypixel /socials).")
    .addStringOption((option) =>
      option.setName("ign").setDescription("Minecraft username").setRequired(true).setAutocomplete(true),
    ),
  json: {} as never,
  async autocomplete(interaction) {
    const focused = String(interaction.options.getFocused());
    const choices = await tame.search(focused);
    await interaction.respond(choices.slice(0, 25).map((p) => ({ name: p.ign, value: p.ign })));
  },
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ign = interaction.options.getString("ign", true);
    const existingLinks = listLinksForUser(interaction.user.id);
    const already = existingLinks.find((row) => row.ign.toLowerCase() === ign.toLowerCase());
    if (already) {
      await interaction.editReply(`Already linked to **${already.ign}**. Use \`/switch\` to make it active.`);
      return;
    }

    let socials: Awaited<ReturnType<typeof tame.socials>> = null;
    try {
      socials = await tame.socials(ign);
    } catch (err) {
      log.warn({ err, ign }, "tame.socials failed");
      await interaction.editReply(
        "Couldn't reach Hypixel to verify the link. Try again in a moment.",
      );
      return;
    }

    if (!socials) {
      await interaction.editReply(`Couldn't find **${ign}** on Mojang.`);
      return;
    }

    if (!socials.discord) {
      await interaction.editReply(
        `**${socials.ign}** doesn't have a Discord set on Hypixel.\n` +
          `In Minecraft, run \`/socials\` and set your Discord to \`${interaction.user.username}\`. Then re-run /link.`,
      );
      return;
    }

    // Discord usernames went one-handle in 2023; legacy users still have a
    // discriminator. Accept either format so people who set their Hypixel
    // social to "user#1234" before the migration aren't stuck.
    const expected = new Set([
      normalizeDiscordHandle(interaction.user.username),
      normalizeDiscordHandle(interaction.user.tag),
    ]);
    const observed = normalizeDiscordHandle(socials.discord);

    if (!expected.has(observed)) {
      await interaction.editReply(
        `Verification failed. **${socials.ign}** has \`${socials.discord}\` set as their Discord on Hypixel — that doesn't match your username \`${interaction.user.username}\`.\n` +
          `Fix: in Minecraft, run \`/socials\` and set Discord to \`${interaction.user.username}\`. Then re-run /link.`,
      );
      return;
    }

    // Save to Postgres first. If this fails, do not create the local link.
    try {
      await tame.pushDiscordLink({
        discordUserId: interaction.user.id,
        discordUsername: interaction.user.username,
        discordTag: interaction.user.tag,
        uuid: socials.uuid,
        ign: socials.ign,
        guildId: interaction.guildId,
        linkedAt: Math.floor(Date.now() / 1000),
      });
    } catch (err) {
      log.warn({ err, userId: interaction.user.id }, "discord-link mirror push failed");
      if (err instanceof TameApiError && err.status === 409) {
        await interaction.editReply(
          `**${socials.ign}** is already claimed by another Discord account. Ask staff if this is a dispute.`,
        );
        return;
      }
      if (err instanceof TameApiError && err.status === 403) {
        await interaction.editReply(
          "Postgres refused the link (Hypixel socials mismatch). Fix `/socials` and try again.",
        );
        return;
      }
      await interaction.editReply(
        "Verified your IGN, but couldn't save the link to Postgres. Try /link again in a moment.",
      );
      return;
    }

    try {
      upsertLink(interaction.user.id, socials.uuid, socials.ign, interaction.guildId);
      const saved = listLinksForUser(interaction.user.id).find((row) => row.uuid === socials!.uuid);
      if (!saved) {
        throw new Error("link verification read-after-write failed");
      }
    } catch (err) {
      log.error({ err, userId: interaction.user.id, uuid: socials.uuid }, "local link save failed");
      await interaction.editReply(
        "Verified your IGN and saved it to Postgres, but couldn't save the bot's local link. Try again in a moment.",
      );
      return;
    }

    const active = getLinkForUser(interaction.user.id);
    const extra =
      existingLinks.length > 0
        ? ` You now have **${existingLinks.length + 1}** linked accounts. Active: **${active?.ign ?? socials.ign}**.`
        : "";
    await interaction.editReply(
      `Linked you to **${socials.ign}** ✓ (verified via Hypixel /socials).${extra}`,
    );
  },
};
linkCommand.json = linkCommand.data.toJSON();

import type { AdminBadgeKey, PlayerPreview, PlayerTrustStatus, TrustSource, TrustSummary, TrustTag } from "../api/tame.ts";

const ADMIN_BADGE_META: Record<AdminBadgeKey, { label: string; glyph: string }> = {
  admin: { label: "Admin", glyph: "✦" },
  mod: { label: "Mod", glyph: "⚔" },
  famous: { label: "Famous", glyph: "★" },
  verified: { label: "Verified", glyph: "✓" },
  linked: { label: "Linked", glyph: "⌬" },
};

/** Discord-safe glyphs — U+2139 ℹ collapses to italic "i" inside *markdown*. */
const DISCORD_TAG_GLYPHS: Record<string, string> = {
  confirmed_cheater: "☠",
  blatant_cheater: "⚠",
  closet_cheater: "⚠",
  caution: "!",
  sniper: "◎",
  legit_sniper: "◎",
  possible_sniper: "◎",
  info: "ⓘ",
  account: "◇",
};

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

function trustSummaryLabel(summary: TrustSummary, safelisted: boolean): string {
  if (safelisted && summary === "clean") return "Safelisted";
  switch (summary) {
    case "confirmed":
      return "Confirmed Cheater";
    case "cheater":
      return "Flagged — Cheater";
    case "sniper":
      return "Flagged — Sniper";
    case "caution":
      return "Caution";
    default:
      return "Clean";
  }
}

function liveSources(trust: PlayerTrustStatus): TrustSource[] {
  return (Object.keys(trust.sources ?? {}) as TrustSource[]).filter((id) => {
    const status = trust.sources?.[id]?.status;
    return status != null && status !== "disabled";
  });
}

function trustIsVisible(trust: PlayerTrustStatus): boolean {
  if (trust.tags.length > 0 || trust.safelisted) return true;
  const live = liveSources(trust);
  if (live.length === 0) return false;
  const bothErrored = live.every((id) => trust.sources?.[id]?.status === "error");
  const rateLimited = live.every((id) => trust.sources?.[id]?.status === "rate_limited");
  return !(bothErrored || rateLimited);
}

/** Prefer Discord-safe glyph; never emit bare "i" for info tags. */
export function discordTrustGlyph(tag: Pick<TrustTag, "key" | "glyph">): string {
  const canonical = DISCORD_TAG_GLYPHS[tag.key];
  if (canonical) return canonical;
  if (!tag.glyph || tag.glyph === "i" || tag.glyph === "ℹ") return "•";
  return tag.glyph;
}

function formatTagChip(tag: TrustTag): string {
  const glyph = discordTrustGlyph(tag);
  const sources = [tag.source, ...(tag.sources ?? [])];
  const uniqueSources = [...new Set(sources)];
  const sourceStr = uniqueSources
    .map((s) => TRUST_SOURCE_LABELS[s] ?? s)
    .join("+");
  const unverified = tag.verified === false ? " (unverified)" : "";
  const base = `${glyph} ${tag.label}${unverified} (${sourceStr})`;
  const reasonParts = uniqueSources
    .map((s) => {
      const r = tag.reasonsBySource?.[s] ?? (s === tag.source ? tag.reason : undefined);
      return r ? `${TRUST_SOURCE_LABELS[s] ?? s}: ${r}` : null;
    })
    .filter((p): p is string => Boolean(p));
  if (reasonParts.length > 1) return `${base}: ${reasonParts.join(" · ")}`;
  if (reasonParts.length === 1) return `${base}: ${reasonParts[0]!.replace(/^[^:]+: /, "")}`;
  return tag.reason ? `${base}: ${tag.reason}` : base;
}

/** Compact badge strip — `✦ Admin · ⚔ Mod`. */
export function formatAdminBadges(badges: readonly AdminBadgeKey[]): string | null {
  if (badges.length === 0) return null;
  return badges.map((key) => `${ADMIN_BADGE_META[key].glyph} ${ADMIN_BADGE_META[key].label}`).join(" · ");
}

/** Badge glyphs only — for fixed-width leaderboard rows. */
export function adminBadgeGlyphs(badges: readonly AdminBadgeKey[]): string {
  if (badges.length === 0) return "";
  return `${badges.map((key) => ADMIN_BADGE_META[key].glyph).join("")} `;
}

export function formatDiscordLink(username: string | null): string | null {
  if (!username) return null;
  return `Linked · @${username}`;
}

/**
 * Community trust summary + tags. Mirrors website semantics: info/account
 * tags keep summary "Clean" and are listed after an em dash with source/reason.
 */
export function formatTrustLine(trust: PlayerTrustStatus | null): string | null {
  if (!trust || !trustIsVisible(trust)) return null;
  if (trust.tags.length === 0 && !trust.safelisted) return null;

  const headline = trustSummaryLabel(trust.summary, trust.safelisted);
  if (trust.tags.length === 0) return `Community trust: ${headline}`;

  const tags = trust.tags.slice(0, 3).map(formatTagChip).join(" · ");
  return `Community trust: ${headline} — ${tags}`;
}

/**
 * Append flair lines (badges, Discord link, trust) below the primary
 * description block. Keeps player-focused embeds aligned with tame.gg's
 * hero chips without crowding the OG image.
 */
export function appendFlairLines(description: string, preview: PlayerPreview): string {
  const lines: string[] = [];
  if (description) lines.push(description);
  const badges = formatAdminBadges(preview.adminBadges ?? []);
  const discord = formatDiscordLink(preview.discordUsername ?? null);
  const trust = formatTrustLine(preview.trust ?? null);

  if (badges) lines.push(`*${badges}*`);
  if (discord) lines.push(`*${discord}*`);
  if (trust) lines.push(`*${trust}*`);
  return lines.join("\n");
}

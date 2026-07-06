import { z } from "zod";

const envSchema = z.object({
  DISCORD_TOKEN: z.string().min(1),
  DISCORD_APP_ID: z.string().min(1),
  DISCORD_DEV_GUILD_ID: z.preprocess((value) => (value === "" ? undefined : value), z.string().min(1).optional()),
  /** JSON API host. Defaults to the Ubuntu stats API. */
  TAME_API_BASE_URL: z.string().url().optional(),
  /** Public stats site base (player pages, OG image paths). */
  TAME_STATS_BASE: z.string().url().optional(),
  /**
   * Legacy combined base (e.g. `https://www.tame.gg/stats`). When set without
   * `TAME_API_BASE_URL`, API calls use the origin with `/stats` stripped.
   */
  TAME_API_BASE: z.string().url().optional(),
  TAME_BOT_TOKEN: z.string().min(1),
  DATABASE_PATH: z.string().min(1).default("./data/bot.db"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  // Set to 0 to disable. Bun.serve binds to 0.0.0.0 by default.
  HEALTH_PORT: z
    .preprocess((v) => (v === "" || v === undefined ? 3000 : Number(v)), z.number().int().min(0).max(65535))
    .default(3000),
  // PUT slash commands to Discord on every boot. Default true so hosts that
  // don't let operators run one-shot scripts (Pterodactyl, etc.) just work.
  // Set to "0" or "false" to suppress.
  AUTO_REGISTER_COMMANDS: z
    .preprocess((v) => v === "0" || v === "false" ? false : true, z.boolean())
    .default(true)
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

function stripTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, "");
}

/**
 * Resolve API vs stats-site bases. Prefer `TAME_API_BASE_URL` (Ubuntu direct);
 * fall back to legacy `TAME_API_BASE` for gradual migration off Vercel.
 */
function resolveTameUrls(input: z.infer<typeof envSchema>): { apiBaseUrl: string; statsBaseUrl: string } {
  const legacy = input.TAME_API_BASE ? stripTrailingSlashes(input.TAME_API_BASE) : undefined;
  const explicitApi = input.TAME_API_BASE_URL ? stripTrailingSlashes(input.TAME_API_BASE_URL) : undefined;
  const explicitStats = input.TAME_STATS_BASE ? stripTrailingSlashes(input.TAME_STATS_BASE) : undefined;

  if (explicitApi) {
    return {
      apiBaseUrl: explicitApi,
      statsBaseUrl: explicitStats ?? "https://tame.gg/stats",
    };
  }

  if (legacy) {
    const statsBaseUrl = legacy.endsWith("/stats") ? legacy : `${legacy}/stats`;
    return {
      apiBaseUrl: statsBaseUrl.replace(/\/stats$/, ""),
      statsBaseUrl,
    };
  }

  return {
    apiBaseUrl: "https://api.tame.gg",
    statsBaseUrl: explicitStats ?? "https://tame.gg/stats",
  };
}

const tameUrls = resolveTameUrls(parsed.data);

/** Origin for tame.gg web APIs gated by `hasAllowedAppOrigin` (not api.tame.gg). */
export const tameSiteOrigin = new URL(
  tameUrls.statsBaseUrl.replace(/\/stats$/, "") || "https://tame.gg",
).origin;

export const env = {
  ...parsed.data,
  tameApiBaseUrl: tameUrls.apiBaseUrl,
  tameStatsBaseUrl: tameUrls.statsBaseUrl,
};

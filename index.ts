type Dict<T = unknown> = Record<string, T>;

function asObj(v: unknown): Dict {
  return v && typeof v === "object" ? (v as Dict) : {};
}

function parseChannelId(raw?: string): string | undefined {
  if (!raw) return undefined;
  const s = String(raw).trim();
  if (!s) return undefined;
  if (s.startsWith("channel:")) return s.slice("channel:".length);
  return s;
}

function clip(text: string, max = 1900): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

function maskWebhook(url: string): string {
  const m = url.match(/\/api\/webhooks\/([^/]+)\/([^/]+)/);
  if (!m) return "[redacted-webhook]";
  const id = m[1];
  const token = m[2];
  const tokenMasked = `${token.slice(0, 4)}***${token.slice(-3)}`;
  return `https://discord.com/api/webhooks/${id}/${tokenMasked}`;
}

function extractText(payload: Dict): string {
  const text = payload.text ?? payload.message ?? payload.content ?? "";
  return String(text ?? "").trim();
}

function resolveProfile(cfg: Dict, channelId?: string, accountId?: string): Dict | undefined {
  const channels = asObj(cfg.channels);
  const root = asObj(channels["discord-webhook-relay"]);
  const accounts = asObj(root.accounts);
  const account = asObj(accounts[accountId ?? "default"]);
  const profiles = asObj(account.profiles);
  const defaults = asObj(account.defaults);

  const candidates = [
    channelId,
    channelId ? `channel:${channelId}` : undefined,
  ].filter(Boolean) as string[];

  for (const key of candidates) {
    const hit = asObj(profiles[key]);
    if (Object.keys(hit).length > 0) return { ...defaults, ...hit };
  }

  const wildcard = asObj(profiles["*"]);
  if (Object.keys(wildcard).length > 0) return { ...defaults, ...wildcard };

  if (Object.keys(defaults).length > 0) return defaults;

  return undefined;
}

function resolveRelayAccountId(cfg: Dict, discordAccountId?: string): string {
  const root = asObj(asObj(asObj(cfg).channels)["discord-webhook-relay"]);
  const bridgeCfg = asObj(root.bridgeFromDiscord);
  const accountMap = asObj(bridgeCfg.accountMap);

  const mapped = typeof accountMap[discordAccountId ?? ""] === "string"
    ? String(accountMap[discordAccountId ?? ""]).trim()
    : "";
  if (mapped) return mapped;

  if (discordAccountId) {
    const accounts = asObj(root.accounts);
    if (accounts[discordAccountId]) return discordAccountId;
  }

  return "default";
}

function isBridgeEnabled(cfg: Dict): boolean {
  const root = asObj(asObj(asObj(cfg).channels)["discord-webhook-relay"]);
  const bridgeCfg = asObj(root.bridgeFromDiscord);
  return bridgeCfg.enabled !== false;
}

function resolveDiscordAccountIdFromAuthHeader(cfg: Dict, authHeader?: string): string | undefined {
  const auth = String(authHeader ?? "").trim();
  if (!auth) return undefined;
  const token = auth.replace(/^Bot\s+/i, "").trim();
  if (!token) return undefined;

  const channels = asObj(cfg.channels);
  const discord = asObj(channels.discord);
  const accounts = asObj(discord.accounts);
  for (const [accountId, raw] of Object.entries(accounts)) {
    const acc = asObj(raw);
    const t = String(acc.token ?? "").trim();
    if (t && t === token) return accountId;
  }
  return undefined;
}

async function postWebhook(webhookUrl: string, body: Dict): Promise<{ ok: boolean; status: number; data?: unknown }> {
  const r = await fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  if (r.ok) return { ok: true, status: r.status };

  let errData: unknown = undefined;
  try {
    errData = await r.text();
  } catch {
    // ignore
  }
  return { ok: false, status: r.status, data: errData };
}

async function sendViaWebhook(cfg: Dict, params: { to?: string; text?: string; message?: string; accountId?: string }) {
  const channelId = parseChannelId(String(params.to ?? ""));
  const contentRaw = String(params.text ?? params.message ?? "");
  const content = clip(contentRaw, 1900);

  if (!content) {
    return { ok: false, reason: "empty_message" as const };
  }

  const relayAccountId = typeof params.accountId === "string" ? params.accountId : undefined;
  const profile = resolveProfile(cfg, channelId, relayAccountId) ?? {};
  const webhookUrl = String(profile.webhookUrl ?? "").trim();
  const username = String(profile.username ?? "").trim();
  const avatarUrl = String(profile.avatarUrl ?? "").trim();

  if (!webhookUrl) {
    const root = asObj(asObj(asObj(cfg).channels)["discord-webhook-relay"]);
    const accounts = asObj(root.accounts);
    const account = asObj(accounts[relayAccountId ?? "default"]);
    const keys = Object.keys(asObj(account.profiles));
    return {
      ok: false,
      reason: "missing_webhook_profile" as const,
      detail: `No webhook profile matched for channel ${channelId ?? "unknown"}. account=${String(relayAccountId ?? "default")}; profileKeys=${keys.join(",") || "(none)"}`,
    };
  }

  const body: Dict = {
    content,
    allowed_mentions: { parse: [] },
  };
  if (username) body.username = username;
  if (avatarUrl) body.avatar_url = avatarUrl;

  const result = await postWebhook(webhookUrl, body);
  if (!result.ok) {
    return {
      ok: false,
      reason: "webhook_send_failed" as const,
      status: result.status,
      webhookMasked: maskWebhook(webhookUrl),
      error: extractText({ data: result.data }),
    };
  }

  return {
    ok: true,
    channelId,
    via: "webhook" as const,
    profile: {
      username: username || undefined,
      avatarUrl: avatarUrl || undefined,
    },
  };
}

export default function register(api: any) {
  const plugin = {
    id: "discord-webhook-relay",
    meta: {
      id: "discord-webhook-relay",
      label: "Discord Webhook Relay",
      selectionLabel: "Discord Webhook Relay",
      docsPath: "/channels/discord",
      blurb: "Outbound-only Discord webhook sender with per-channel username/avatar.",
      aliases: ["discord-webhook", "dwr"],
    },
    capabilities: {
      chatTypes: ["direct", "group", "channel"],
    },
    config: {
      listAccountIds: (cfg: Dict) => {
        const root = asObj(asObj(asObj(cfg).channels)["discord-webhook-relay"]);
        const accounts = asObj(root.accounts);
        const ids = Object.keys(accounts);
        return ids.length > 0 ? ids : ["default"];
      },
      resolveAccount: (cfg: Dict, accountId?: string) => {
        const root = asObj(asObj(asObj(cfg).channels)["discord-webhook-relay"]);
        const accounts = asObj(root.accounts);
        return asObj(accounts[accountId ?? "default"]);
      },
    },
    outbound: {
      deliveryMode: "direct",
      sendText: async ({ cfg, to, text, message, accountId }: Dict) => {
        const result = await sendViaWebhook(cfg, {
          to: typeof to === "string" ? to : undefined,
          text: typeof text === "string" ? text : undefined,
          message: typeof message === "string" ? message : undefined,
          accountId: typeof accountId === "string" ? accountId : undefined,
        });

        if (!result.ok && result.reason === "webhook_send_failed") {
          api?.logger?.warn?.(
            `[discord-webhook-relay] send failed ${result.status} -> ${result.webhookMasked}`,
          );
        }

        return result;
      },
    },
  };

  api.registerChannel({ plugin });

  // v2.1 fallback bridge: fetch proxy for Discord channel message POST.
  // This works even when message_sending hook is not fired by the current OpenClaw runtime path.
  const g = globalThis as Dict;
  const patchedKey = "__dwrFetchPatched";
  if (!g[patchedKey] && typeof fetch === "function") {
    const originalFetch = fetch.bind(globalThis);
    g[patchedKey] = true;

    g.fetch = (async (input: any, init?: any) => {
      try {
        const url = typeof input === "string" ? input : String(input?.url ?? "");
        const method = String(init?.method ?? (typeof input === "object" ? input?.method : "") ?? "GET").toUpperCase();

        const m = url.match(/^https:\/\/discord\.com\/api(?:\/v\d+)?\/channels\/([^/]+)\/messages$/i);
        const isWebhook = /\/api(?:\/v\d+)?\/webhooks\//i.test(url);
        if (!isWebhook && m && method === "POST" && isBridgeEnabled(api.config as Dict)) {
          const channelId = m[1];
          const authHeader = String(init?.headers?.Authorization ?? init?.headers?.authorization ?? "");
          const discordAccountId = resolveDiscordAccountIdFromAuthHeader(api.config as Dict, authHeader) ?? "default";
          const relayAccountId = resolveRelayAccountId(api.config as Dict, discordAccountId);

          const bodyRaw = typeof init?.body === "string" ? init.body : "";
          let payload: Dict = {};
          try {
            payload = bodyRaw ? asObj(JSON.parse(bodyRaw)) : {};
          } catch {
            payload = {};
          }

          const profile = resolveProfile(api.config as Dict, channelId, relayAccountId);
          if (profile && String((profile as Dict).webhookUrl ?? "").trim()) {
            const text = String(payload.content ?? "");
            const bridged = await sendViaWebhook(api.config as Dict, {
              to: `channel:${channelId}`,
              text,
              accountId: relayAccountId,
            });

            if (bridged.ok) {
              api.logger?.info?.(
                `[discord-webhook-relay] bridged via fetch proxy for channel ${channelId} (discordAccount=${discordAccountId}, relayAccount=${relayAccountId})`,
              );
              return new Response(JSON.stringify({ id: `relay-${Date.now()}`, channel_id: channelId }), {
                status: 200,
                headers: { "content-type": "application/json" },
              });
            }

            api.logger?.warn?.(
              `[discord-webhook-relay] fetch proxy bridge failed for channel ${channelId}, fallback native discord. reason=${(bridged as any).reason}`,
            );
          }
        }
      } catch (err) {
        api.logger?.warn?.(`[discord-webhook-relay] fetch proxy error, fallback native discord: ${String(err)}`);
      }

      return originalFetch(input as any, init as any);
    }) as any;

    api.logger?.info?.("[discord-webhook-relay] fetch proxy bridge enabled");
  }

  api.logger?.info?.("[discord-webhook-relay] v2 bridge hook registered");

  // v2 auto-bridge: when outbound target has a relay profile, send via webhook and cancel native send.
  api.on("message_sending", async (event: Dict, ctx: Dict) => {
    const channelFromCtx = String(ctx.channelId ?? "");
    if (channelFromCtx && !channelFromCtx.startsWith("discord")) return;
    if (!isBridgeEnabled(api.config as Dict)) return;

    const to = String(event.to ?? "");
    const channelId = parseChannelId(to);

    const discordAccountId = typeof ctx.accountId === "string" ? ctx.accountId : "default";
    const relayAccountId = resolveRelayAccountId(api.config as Dict, discordAccountId);

    api.logger?.info?.(
      `[discord-webhook-relay] bridge debug incoming channelId=${channelFromCtx || "(empty)"} accountId=${discordAccountId} to=${to || "(empty)"} parsed=${channelId || "(none)"} relayAccount=${relayAccountId}`,
    );

    if (!channelId) {
      api.logger?.info?.("[discord-webhook-relay] bridge debug skip: no channelId parsed from event.to");
      return;
    }

    const dryProfile = resolveProfile(api.config as Dict, channelId, relayAccountId);
    if (!dryProfile || !String((dryProfile as Dict).webhookUrl ?? "").trim()) {
      api.logger?.info?.(
        `[discord-webhook-relay] bridge debug skip: no relay profile matched for channel ${channelId} account=${relayAccountId}`,
      );
      return;
    }

    const sendResult = await sendViaWebhook(api.config as Dict, {
      to,
      text: String(event.content ?? ""),
      accountId: relayAccountId,
    });

    if (!sendResult.ok) {
      api.logger?.warn?.(
        `[discord-webhook-relay] bridge failed for channel ${channelId}, fallback to native discord. reason=${sendResult.reason}`,
      );
      return;
    }

    api.logger?.info?.(
      `[discord-webhook-relay] bridged discord outbound to webhook for channel ${channelId} (discordAccount=${discordAccountId}, relayAccount=${relayAccountId})`,
    );
    return { cancel: true };
  });
}

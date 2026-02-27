# discord-webhook-relay

OpenClaw standalone plugin for sending Discord messages through webhooks.

OpenClaw 独立插件：通过 webhook 发送 Discord 消息。

| 图 1：原始 bot 设置（默认头像与昵称） | 图 2：新的皮肤和昵称（示例 A） | 图 3：新的皮肤和昵称（示例 B） |
| --- | --- | --- |
| ![图1-原始bot设置](img/tmp5B7E.png) | ![图2-新的皮肤和昵称A](img/image.png) | ![图3-新的皮肤和昵称B](img/tmp6475.png) |


---


## 中文说明（ZH）

除了多agent(openclaw设置多个agent,discord设置多个apllication(bot))协作之外，在一些场景下，我们还希望能更灵活地控制消息在 Discord 中的展示效果（比如不同频道使用不同的名字/头像）。

本插件通过 webhook 转发消息，提供了按频道定制名字/头像的能力。(openclaw的一个agent，discord的一个application(bot)，但在不同的频道中显示为不同的名字/头像)。

### 功能概览

- 新增 channel：`discord-webhook-relay`
- 按目标 `channelId` 选择对应 webhook
- 每个频道可单独配置 `username` / `avatarUrl`
- 自动桥接：在 Discord 会话中，命中 relay profile 的频道会自动改走 webhook

> 说明：本插件是“通过 webhook 发消息”。如果你希望某些频道继续使用官方 Discord bot 默认头像/昵称，不要给这些频道配置 relay profile（或关闭桥接）即可。

### 目录结构

```text
discord-webhook-relay/
├─ index.ts
├─ openclaw.plugin.json
├─ package.json
└─ README.md
```

### 安装与启用

```bash
# 1) link 安装（开发期推荐）
openclaw plugins install -l ~/project/discord-webhook-relay

# 2) 启用插件
openclaw plugins enable discord-webhook-relay

# 3) 诊断检查
openclaw plugins doctor

# 4) 重启 gateway
openclaw gateway restart
```

### 配置示例

将以下配置合并到 OpenClaw 配置中（核心路径：`channels.discord-webhook-relay`）：

```yaml
channels:
  discord-webhook-relay:
    # 自动桥接配置
    bridgeFromDiscord:
      enabled: true

    accounts:
      default:
        # defaults 会被该 account 下所有 profile 继承（可选）
        defaults:
          # username: "默认名字"
          # avatarUrl: "https://example.com/default.jpg"

        profiles:
          "channelId2":
            webhookUrl: "https://discord.com/api/webhooks/ID_A/TOKEN_A"
            # username: "namebbb"   # webhook页面也可以设置头像和昵称
            # avatarUrl: "https://www.xxx.com/img2.jpg"

          "channelId3":
            webhookUrl: "https://discord.com/api/webhooks/ID_B/TOKEN_B"
            # username: "nameccc"
            # avatarUrl: "https://www.xxx.com/img3.jpg"
```

### 场景示例

- 频道 `channelId1`：继续走官方 `discord` channel（默认 bot 头像/昵称）
- 频道 `channelId2`：走 `discord-webhook-relay`（`namebbb + img2`）
- 频道 `channelId3`：走 `discord-webhook-relay`（`nameccc + img3`）


---

## English (EN)

In some scenarios, besides multi-agent collaboration (multiple agents in OpenClaw, multiple applications(bots) in Discord), we also want more flexible control over how messages are displayed in Discord (e.g. different name/avatar for different channels).

This plugin relays messages through webhooks, providing the ability to customize name/avatar per channel. (one agent in OpenClaw, one application(bot) in Discord, but can show different name/avatar in different channels).

### Overview

- Adds a new channel: `discord-webhook-relay`
- Selects webhook by target `channelId`
- Supports per-channel `username` / `avatarUrl`
- Auto-bridging: in Discord sessions, channels that match relay profiles are automatically sent through webhook

> Note: This plugin sends messages via webhook. If you want some channels to keep the official Discord bot name/avatar, simply do not configure relay profiles for those channels (or disable bridging).

### Project Structure

```text
discord-webhook-relay/
├─ index.ts
├─ openclaw.plugin.json
├─ package.json
└─ README.md
```

### Installation & Enablement

```bash
# 1) Install by link (recommended for development)
openclaw plugins install -l ~/project/discord-webhook-relay

# 2) Enable plugin
openclaw plugins enable discord-webhook-relay

# 3) Run diagnostics
openclaw plugins doctor

# 4) Restart gateway
openclaw gateway restart
```

### Configuration Example

Merge the following into your OpenClaw config (key path: `channels.discord-webhook-relay`):

```yaml
channels:
  discord-webhook-relay:
    # Auto-bridge configuration
    bridgeFromDiscord:
      enabled: true

    accounts:
      default:
        # Optional defaults inherited by all profiles in this account
        defaults:
          # username: "Default Name"
          # avatarUrl: "https://example.com/default.jpg"

        profiles:
          "channelId2":
            webhookUrl: "https://discord.com/api/webhooks/ID_A/TOKEN_A"
            # username: "namebbb"  # You can also set name/avatar in the webhook settings page
            # avatarUrl: "https://www.xxx.com/img2.jpg"

          "channelId3":
            webhookUrl: "https://discord.com/api/webhooks/ID_B/TOKEN_B"
            username: "nameccc"
            avatarUrl: "https://www.xxx.com/img3.jpg"
```

### Example Routing Scenario

- Channel `channelId1`: keep using official `discord` channel (default bot name/avatar)
- Channel `channelId2`: send via `discord-webhook-relay` (`namebbb + img2`)
- Channel `channelId3`: send via `discord-webhook-relay` (`nameccc + img3`)

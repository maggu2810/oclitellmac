# Configuration Reference

This document provides detailed configuration options for the oclitellmac server plugin.

**Quick Links:**
- [Installation Guide](INSTALL.md) - Setup and verification steps
- [Feature Overview](../README.md) - What oclitellmac can do
- [Example Configuration](../server/config-example.json) - Complete configuration examples

## Table of Contents

1. [Configuration File Location](#configuration-file-location)
2. [Quick Start Configuration](#quick-start-configuration)
3. [Endpoint Configuration Reference](#endpoint-configuration-reference)
4. [Global Options Reference](#global-options-reference)
5. [Model Category Filtering](#model-category-filtering)
6. [Multiple Endpoints Example](#multiple-endpoints-example)
7. [Advanced Configuration](#advanced-configuration)

## Configuration File Location

The server plugin reads its configuration from `server.json` in the XDG config directory.

### Default Paths

**Linux (Default)**:
```
~/.config/oclitellmac/server.json
```

**Linux (Custom XDG Variables)**:
```bash
export XDG_CONFIG_HOME="$HOME/my-config"
export XDG_STATE_HOME="$HOME/my-state"
```
- Config: `~/my-config/oclitellmac/server.json`
- State: `~/my-state/oclitellmac/`

**macOS** (Unix-style paths):
```
~/.config/oclitellmac/server.json
```

**Windows** (Unix-style paths):
```
C:\Users\username\.config\oclitellmac\server.json
```

### XDG Environment Variables

The plugin respects these environment variables on Linux:

- **`XDG_CONFIG_HOME`**: Override config directory (default: `~/.config`)
- **`XDG_STATE_HOME`**: Override state directory (default: `~/.local/state`)

**Note**: These environment variables are only meaningful on Linux. On macOS and Windows, the plugin uses the default Unix-style paths (matching OpenCode core behavior).

### State Directory

The plugin writes cached data and budget information to:

```
~/.local/state/oclitellmac/
├── providers/          # Cached provider & model data
│   ├── litellm-prod.json
│   └── litellm-dev.json
└── key-info/           # Budget/usage data (for TUI display)
    ├── litellm-prod.json
    └── litellm-dev.json
```

## Quick Start Configuration

Create `~/.config/oclitellmac/server.json` with a minimal configuration:

```json
{
  "endpoints": [
    {
      "baseUrl": "https://your-litellm-proxy.example.com",
      "apiKey": "sk-your-api-key",
      "providerKey": "my-litellm",
      "enabled": true
    }
  ]
}
```

This minimal configuration:
- Connects to a single LiteLLM endpoint
- Uses default options (30s timeout, 60s budget polling, fallback enabled)
- Shows only chat models (non-chat models blacklisted by default)

Restart OpenCode to apply the configuration.

## Endpoint Configuration Reference

Each endpoint in the `endpoints` array supports the following fields:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `baseUrl` | string | ✅ | LiteLLM proxy base URL (without `/v1`) |
| `apiKey` | string | ✅ | Bearer token for API authentication |
| `providerKey` | string | ✅ | Unique provider identifier (used in OpenCode model picker) |
| `providerName` | string | ❌ | Display name in OpenCode UI (auto-formatted from `providerKey` if omitted) |
| `enabled` | boolean | ❌ | Default: `true`. Whether to load this endpoint |
| `enabledCategories` | string[] | ❌ | Non-chat model categories to enable (see [Model Category Filtering](#model-category-filtering)) |
| `enableAllCategories` | boolean | ❌ | Default: `false`. Enable all non-chat models |
| `anthropicModels` | string[] | ❌ | Default: `["claude-*"]`. Model ID patterns that use the Anthropic-native route (see [`anthropicModels`](#anthropicmodels-optional)) |
| `cacheBreakpointModels` | string[] | ❌ | Default: `[]`. Model ID patterns that stay on the OpenAI-compatible route but get prompt-cache breakpoints (see [`cacheBreakpointModels`](#cachebreakpointmodels-optional)) |

### Field Details

#### `baseUrl` (required)

The base URL of your LiteLLM proxy **without** the `/v1` suffix.

**Examples:**
```json
"baseUrl": "https://litellm.example.com"           // ✅ Correct
"baseUrl": "https://litellm.example.com/v1"        // ❌ Wrong (don't include /v1)
"baseUrl": "https://litellm.example.com:8080"      // ✅ Correct (custom port)
```

#### `apiKey` (required)

Bearer token for authenticating with the LiteLLM proxy. This is typically a key created in LiteLLM's key management system.

```json
"apiKey": "sk-1234567890abcdef"
```

The plugin automatically injects this key into all OpenCode requests for models from this provider.

##### Where the key is exposed

The plugin keeps the key in `server.json` and in memory, and it writes it nowhere else (not to
the budget files, the provider cache or the logs). OpenCode v2 gets the key as part of the
provider settings, so the local OpenCode server returns it from `GET /api/provider` and
`GET /api/model` to any caller that authenticates with the service password.

- **Who can read it:** only your own user. `server.json`, the service password files and
  OpenCode's database are all mode 0600. A process running as you can already read the key from
  `server.json`, and any key stored with `/connect` from `opencode.db`, which OpenCode does not
  encrypt. The local API gives such a process nothing it could not get otherwise.
- **What to avoid:** pasting or sharing responses of those two endpoints, for example from a REST
  client. They list every configured key at once. The sidebar and the model picker do not show keys.
- **The agent runs as you:** its file and shell tools can read these files unless OpenCode's
  permission rules stop them. `external_directory` asks by default for paths outside the project,
  and a `read` rule can deny paths. The rules below follow the format of the OpenCode permission
  documentation. They have not been tested against this plugin, and they only guard against
  accidental or prompted access.

```json
{
  "permission": {
    "external_directory": {
      "~/.config/oclitellmac/**": "deny",
      "~/.local/share/opencode/**": "deny"
    },
    "read": {
      "~/.config/oclitellmac/**": "deny",
      "~/.local/share/opencode/**": "deny"
    }
  }
}
```

A plugin cannot keep the key out of the provider settings by storing it as an OpenCode
credential instead: it can add one but not remove it, so keys would stay in the database.

#### `providerKey` (required)

Unique identifier for this provider. Used internally by OpenCode and displayed in the model picker.

**Requirements:**
- Must be unique across all endpoints
- Use lowercase with hyphens (e.g., `litellm-prod`, `litellm-dev`)

```json
"providerKey": "litellm-prod"
```

#### `providerName` (optional)

Human-readable display name shown in OpenCode UI. If omitted, the plugin auto-formats `providerKey`:
- `litellm-prod` → `Litellm Prod`
- `my-llm-api` → `My Llm Api`

```json
"providerName": "LiteLLM Production"
```

#### `enabled` (optional)

Set to `false` to temporarily disable an endpoint without removing it from the config.

```json
"enabled": false  // Endpoint ignored, models not loaded
```

Default: `true`

#### `enabledCategories` (optional)

Array of non-chat model categories to enable. See [Model Category Filtering](#model-category-filtering) for details.

```json
"enabledCategories": ["embedding", "audio_speech"]
```

#### `enableAllCategories` (optional)

Set to `true` to enable all model categories (chat, embedding, TTS, image generation, etc.).

```json
"enableAllCategories": true
```

Default: `false` (only chat models enabled)

#### `providerOptions` (optional)

Timeout and encoding fields are forwarded into the provider's `settings`, alongside
`baseURL` and `apiKey`. Timeouts are in milliseconds. `cacheTTL` becomes the provider's
`settings.cache.ttl`. `setCacheKey` is set once on
the provider as `compatibility.supportsPromptCacheKey`, and models on the Anthropic route
turn it off again.

```json
"providerOptions": {
  "timeout": 600000,
  "chunkTimeout": 30000,
  "headerTimeout": 10000,
  "setCacheKey": true,
  "cacheTTL": "1h"
}
```

| Field | Type | Description |
|-------|------|-------------|
| `timeout` | number \| `false` | Request timeout in milliseconds. `false` disables it. OpenCode sets no limit when unset. |
| `chunkTimeout` | number \| `false` | Timeout in milliseconds between streamed SSE chunks. `false` disables it. OpenCode's default is 15 minutes (v2.1+; 5 minutes before). |
| `headerTimeout` | number \| `false` | Timeout in milliseconds to wait for response headers. `false` disables it. OpenCode's default is 5 minutes. |
| `encoding` | `"zstd"` \| `"gzip"` \| `"none"` | Compression of JSON request bodies (OpenCode v2.1+). Only set it for a gateway known to decode `Content-Encoding` on requests; otherwise requests fail. Unset sends plain JSON. |
| `setCacheKey` | boolean | Send OpenAI's `prompt_cache_key` on OpenAI-compatible models. It has no effect on Anthropic prompt caching, and is ignored for models on the Anthropic route. |
| `cacheTTL` | string | Prompt-cache lifetime such as `"5m"` or `"1h"` (`<number>` + `ms`, `s`, `m`, `h` or `d`; OpenCode v2.2+), sent as given. Unset uses the provider default. See [Prompt cache lifetime](#prompt-cache-lifetime). |

All fields are optional and omitted from the generated provider config when
not set.

#### `anthropicModels` (optional)

Glob patterns (`*` wildcard, case-insensitive) matched against model IDs.
Matching models use OpenCode's Anthropic-native Messages route (`/v1/messages`)
instead of the OpenAI-compatible chat route. They stay under the same provider,
with the same `apiKey` and `baseURL`, so the model picker and budget display do
not change.

By default, only the Anthropic route sends `cache_control` breakpoints, so Claude models
need it for prompt caching. For models that must stay on the OpenAI-compatible route, see
[`cacheBreakpointModels`](#cachebreakpointmodels-optional). Reasoning variants are built from the flags LiteLLM
reports in `/v1/model/info`: adaptive models get effort levels, other reasoning
models get token-budget variants.

```json
"anthropicModels": ["claude-*"]
```

The default is `["claude-*"]`, which also covers aliases such as
`claude-sonnet-latest`. Use `[]` to keep every model on the OpenAI-compatible
route. The gateway must expose `POST <baseUrl>/v1/messages`; check that
before relying on the default.

#### `cacheBreakpointModels` (optional)

Glob patterns, matched like `anthropicModels`, for models that stay on the OpenAI-compatible
route but should still get Anthropic-style `cache_control` breakpoints. The plugin marks them
with `compatibility.cacheFormat: "anthropic"`, and OpenCode then adds the same breakpoints as on
the Anthropic route. This needs OpenCode v2.1 or later; older versions ignore the field.

```json
"cacheBreakpointModels": ["my-claude-alias", "bedrock-claude-*"]
```

Use it for models that LiteLLM serves from Anthropic (or another provider that honors
`cache_control`) under a name `anthropicModels` does not match, or that you deliberately keep on
the OpenAI-compatible route. The gateway must forward `cache_control` for it to have any effect.
Do not list models from providers that cache automatically, such as OpenAI or Gemini: for them
the markers are useless, and for Gemini LiteLLM turns them into paid explicit caching. Models
matching `anthropicModels` already get breakpoints and are not affected. The default `[]`
changes nothing.

##### Prompt cache lifetime

On the Anthropic route OpenCode marks up to four cache breakpoints per request (last tool,
first and last system block, newest message). The provider then keeps those prefixes
cached for a limited time, and every use of a cached prefix extends it:

- A request that finds its prefix cached reads it at the cache-read rate. Only the
  new tail is written. This is the normal case during an active session.
- A prefix that was not used within the lifetime is dropped. The next request pays
  the cache-write rate for the whole context again, which is the most expensive
  request of a session.

The default lifetime is 5 minutes, measured from the start of the last request
that used the entry. The 1-hour lifetime costs more per cache write (2x instead of
1.25x the input price) and pays off only when pauses between prompts are longer than
5 minutes. Cache reads cost the same for both.

Where the lifetime is decided:

| Layer | Can change it? |
|---|---|
| `server.json` | Yes, with `providerOptions.cacheTTL` (OpenCode v2.2+). It applies to every model of the endpoint; model variants cannot change it. |
| OpenCode | Puts the provider's `cache.ttl` as `ttl` on each breakpoint. Without it the breakpoints have no `ttl` (5 minutes). |
| LiteLLM | Yes, if whoever operates the gateway enables gateway-side injection. `litellm_settings.enable_anthropic_prompt_caching` with `anthropic_prompt_caching_ttl: "1h"` adds breakpoints for requests that have none. LiteLLM leaves requests that already carry `cache_control` alone, so it does not change what OpenCode sends. |
| Anthropic | Defines the allowed values (5 minutes or 1 hour) and the prices. |

On the Anthropic route and for `cacheBreakpointModels`, `cacheTTL` is the `ttl` of each
`cache_control` marker; Anthropic accepts `"5m"` and `"1h"`. On the plain OpenAI-compatible
route OpenCode sends `"24h"` as `prompt_cache_retention: "24h"` and any other value as
`prompt_cache_options: { ttl }`. Older OpenAI models reject `prompt_cache_options` with a 400
error, so set `cacheTTL` only for gateways and models that accept it.

To see cache behavior in a session, run the report script (see [Cache Report](#cache-report)).

#### Cache Report

`scripts/cache-report.ts` prints one row per model request of an OpenCode session: input,
cache read, cache write, output, cost and cache hit rate. The numbers come from
OpenCode's database, which it opens read-only, and no prompt content is read.

```bash
bun scripts/cache-report.ts --list                   # recent sessions
bun scripts/cache-report.ts                          # latest session
bun scripts/cache-report.ts <session-id> --last 10   # last 10 requests
bun scripts/cache-report.ts <session-id> --log       # add prefix diagnostics
bun scripts/cache-report.ts --since 2026-10-08 --model sonnet --format markdown
```

With `--log` it joins the lines that `cachePrefixDiagnostics` writes to `server.log`:
breakpoint count, tool count, short hashes of the tool schema and request options, and the
index of the first block that changed since the previous request. A healthy session has
4 breakpoints, constant hashes and an index that only grows. A row with 0 breakpoints or a
low index is a request whose prefix changed, and the cache write on that row is the cost.
Requests the plugin does not log, such as title generation, show `-`. Run
`bun scripts/cache-report.ts --help` for all options.

## Global Options Reference

The optional `options` object configures global plugin behavior:

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `timeout` | number | `30` | HTTP request timeout in seconds |
| `budgetPollInterval` | number | `60` | How often to poll `/key/info` in seconds |
| `fallbackToCache` | boolean | `true` | Use cached data if endpoint unreachable |
| `cachePrefixDiagnostics` | boolean | `false` | Log request counts and hashes to `server.log` to diagnose prompt-cache misses |
| `budgetUpdateDiagnostics` | boolean | `false` | Log a line to `server.log` for every budget refresh |
| `tui.logLevel` | string | `"warn"` | Lowest level the sidebar plugin logs: `error`, `warn`, `info` or `debug` |
| `tui.sidebarMode` | string | `"current"` | What the sidebar shows at startup: `current`, `all`, `hidden` or `masked` |

### Configuration Example

```json
{
  "endpoints": [ /* ... */ ],
  "options": {
    "timeout": 30,
    "budgetPollInterval": 60,
    "fallbackToCache": true
  }
}
```

### Option Details

#### `tui`

Settings of the sidebar plugin, which reads them from this file once at startup.

```json
"options": {
  "tui": { "logLevel": "warn", "sidebarMode": "current" }
}
```

`logLevel` is the lowest level written to `~/.local/state/oclitellmac/log/tui/`. At the default
`warn` the sidebar logs only problems, such as an unreadable budget file, and creates no log
file while nothing goes wrong. `info` adds start, stop and watcher messages, and `debug` adds
every budget reload. At most 5 log files of 1 MiB are kept.

`sidebarMode` is the start value for what the sidebar shows:

| Mode | Shows |
|---|---|
| `current` | The budget of the provider of the selected model only |
| `all` | The budgets of all providers |
| `hidden` | One line saying the budget is hidden, no names or amounts |
| `masked` | Progress bar and percent of the selected provider only, no names, amounts or dates |

While OpenCode runs, the `/budget` command (also in the command palette) switches the mode. It
opens a list, and `/budget masked` sets a mode directly. The choice is stored per user and
applies to all TUI windows. It replaces `sidebarMode` after the first change.

A key without a budget limit (or a limit of 0) shows its spend and "No budget limit" instead of
a progress bar.

#### `budgetUpdateDiagnostics`

Budget data is refreshed once a minute per endpoint and again on every prompt. When
`true`, each refresh logs `Budget data updated for <providerKey>` to
`~/.local/state/oclitellmac/server.log`. The default is `false`, because with many
endpoints this is dozens of lines per minute. Failed refreshes are always logged.

#### `cachePrefixDiagnostics`

When `true`, each primary model request appends one JSON line to
`~/.local/state/oclitellmac/server.log` with only counts and hashes (breakpoint
count, system and tool counts, tool-schema hash, stable-prefix hash, options
hash, and the index of the first block that changed since the previous request
in the same session). It never logs prompt, tool or file content.

#### `timeout`

Maximum time (in seconds) to wait for LiteLLM API responses.

**Recommendations:**
- **Fast local network**: `10-15` seconds
- **Internet endpoints**: `30` seconds (default)
- **Slow/unreliable connections**: `60-90` seconds

#### `budgetPollInterval`

How often (in seconds) to poll the `/key/info` endpoint for budget updates. The provider you
used in the last 30 minutes is polled every interval. All other providers are polled every 10
intervals, so many idle keys cost almost nothing. A request also refreshes the budget of the
provider it uses, at most once every 10 seconds.

**Recommendations:**
- **High-frequency usage**: `30-60` seconds (default: 60)
- **Low-frequency usage**: `300` seconds (5 minutes)
- **Budget tracking disabled**: Set to a very high value (e.g., `86400` = 1 day)

**Note**: The plugin also fetches budget data after each chat message, so this interval is mainly for passive updates.

#### `fallbackToCache`

If `true`, the plugin uses cached model data when an endpoint is unreachable.

**Behavior:**
- `true` (default): Provider remains available with cached models, logs warning
- `false`: Provider fails to load if endpoint unreachable

**Recommendations:**
- **Development/testing**: `true` (more forgiving)
- **Production**: `true` (prevents outages from affecting model availability)
- **Always fresh data**: `false` (requires endpoint to be reachable)

## Model Category Filtering

By default, the plugin **blacklists non-chat models** to keep the model picker clean. Non-chat models (embeddings, TTS, image generation, etc.) are still fetched and cached, but hidden from the OpenCode UI.

### Default Behavior (Chat Models Only)

```json
{
  "endpoints": [
    {
      "providerKey": "litellm-prod",
      "baseUrl": "https://litellm.example.com",
      "apiKey": "sk-..."
    }
  ]
}
```

Only chat models appear in the model picker.

### Enable Specific Categories

To enable specific non-chat model categories:

```json
{
  "endpoints": [
    {
      "providerKey": "litellm-with-embeddings",
      "baseUrl": "https://litellm.example.com",
      "apiKey": "sk-...",
      "enabledCategories": ["embedding", "audio_speech"]
    }
  ]
}
```

This configuration:
- ✅ Enables: Chat models, embedding models, TTS models
- ❌ Blacklists: Image generation, transcription, video, OCR, ranking, router

### Enable All Non-Chat Models

To enable **all** non-chat models:

```json
{
  "endpoints": [
    {
      "providerKey": "litellm-all-models",
      "baseUrl": "https://litellm.example.com",
      "apiKey": "sk-...",
      "enableAllCategories": true
    }
  ]
}
```

### Available Categories

| Category | Description | Examples |
|----------|-------------|----------|
| `embedding` | Text embedding models | `text-embedding-ada-002`, `text-embedding-3-large` |
| `audio_speech` | Text-to-speech (TTS) | `tts-1`, `tts-1-hd` |
| `transcription` | Speech-to-text (STT) | `whisper-1` |
| `image_generation` | Image generation | `dall-e-3`, `stable-diffusion-xl` |
| `video_generation` | Video generation | Model-specific |
| `ocr` | Document analysis / OCR | Model-specific |
| `ranking` | Reranking models | Model-specific |
| `router` | Model routing / moderation | Model-specific |

**Note**: Chat models are **always enabled** regardless of category settings.

### Image Generation Models

Enabled `image_generation` models are registered as OpenCode image models (`type: "image"`)
that use the bundled `@opencode/ai/providers/openai-compatible/images` package, which calls
LiteLLM's `/v1/images/generations`. They do not appear in the chat model picker; instead they
make OpenCode's built-in `image_generate` tool available. This needs OpenCode v2.2 or later.

### Per-Endpoint Category Filtering

You can configure different category filters for each endpoint:

```json
{
  "endpoints": [
    {
      "providerKey": "litellm-chat-only",
      "baseUrl": "https://chat.example.com",
      "apiKey": "sk-..."
      // No categories specified → chat models only
    },
    {
      "providerKey": "litellm-with-embeddings",
      "baseUrl": "https://embeddings.example.com",
      "apiKey": "sk-...",
      "enabledCategories": ["embedding"]
    },
    {
      "providerKey": "litellm-all",
      "baseUrl": "https://all.example.com",
      "apiKey": "sk-...",
      "enableAllCategories": true
    }
  ]
}
```

## Multiple Endpoints Example

Configure multiple LiteLLM proxies with different settings:

```json
{
  "endpoints": [
    {
      "providerKey": "litellm-prod",
      "providerName": "LiteLLM Production",
      "baseUrl": "https://litellm-prod.example.com",
      "apiKey": "sk-prod-key-123",
      "enabled": true
    },
    {
      "providerKey": "litellm-dev",
      "providerName": "LiteLLM Development",
      "baseUrl": "https://litellm-dev.example.com",
      "apiKey": "sk-dev-key-456",
      "enabled": true,
      "enabledCategories": ["embedding"]
    },
    {
      "providerKey": "litellm-staging",
      "providerName": "LiteLLM Staging",
      "baseUrl": "https://litellm-staging.example.com",
      "apiKey": "sk-staging-key-789",
      "enabled": false,
      "enableAllCategories": true
    }
  ],
  "options": {
    "timeout": 30,
    "budgetPollInterval": 60,
    "fallbackToCache": true
  }
}
```

This configuration:
- **litellm-prod**: Chat models only (production environment)
- **litellm-dev**: Chat + embedding models (development environment)
- **litellm-staging**: Disabled (not loaded), but configured for easy enabling

## Advanced Configuration

### Tuning Timeout for Slow Connections

If you experience frequent timeouts with a slow or high-latency endpoint:

```json
{
  "endpoints": [
    {
      "providerKey": "slow-endpoint",
      "baseUrl": "https://slow.example.com",
      "apiKey": "sk-..."
    }
  ],
  "options": {
    "timeout": 90  // Increased from default 30s
  }
}
```

### Aggressive Budget Polling

For high-frequency usage where you need near-real-time budget tracking:

```json
{
  "options": {
    "budgetPollInterval": 30  // Poll every 30 seconds instead of 60
  }
}
```

**Warning**: More frequent polling increases API load. The plugin already refreshes the budget of the provider you use on each request, so this is mainly for passive monitoring.

### Disable Fallback for Testing

To ensure your configuration always uses live data (useful for testing):

```json
{
  "options": {
    "fallbackToCache": false  // Fail if endpoint unreachable
  }
}
```

With this setting, the plugin will fail to load providers if the endpoint is down, rather than using cached data.

### Debugging Configuration

To test a new endpoint without affecting existing ones:

1. Add the new endpoint with `enabled: false`
2. Restart OpenCode (nothing changes)
3. Set `enabled: true` for the new endpoint
4. Restart OpenCode again (new endpoint loads)
5. Check logs for errors
6. If issues occur, set `enabled: false` and investigate

```json
{
  "endpoints": [
    {
      "providerKey": "existing-prod",
      "baseUrl": "https://prod.example.com",
      "apiKey": "sk-prod",
      "enabled": true
    },
    {
      "providerKey": "new-test-endpoint",
      "baseUrl": "https://test.example.com",
      "apiKey": "sk-test",
      "enabled": false  // Start disabled for testing
    }
  ]
}
```

## See Also

- [Installation Guide](INSTALL.md) - Setup and verification
- [README.md](../README.md) - Features and architecture
- [server/config-example.json](../server/config-example.json) - Complete configuration examples
- [PATH-STRATEGY.md](PATH-STRATEGY.md) - Path management rationale

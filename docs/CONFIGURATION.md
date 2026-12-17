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
| `apiKey` | string | ✅ | Bearer token for API authentication. Supports `{file:path}` and `{env:VAR}` (see [Secrets from files and environment variables](#secrets-from-files-and-environment-variables)) |
| `providerKey` | string | ✅ | Unique provider identifier (used in OpenCode model picker) |
| `providerName` | string | ❌ | Display name in OpenCode UI (auto-formatted from `providerKey` if omitted) |
| `enabled` | boolean | ❌ | Default: `true`. Whether to load this endpoint |
| `registerModels` | boolean | ❌ | Default: `true`. `false` tracks only the key's budget and registers no models (see [`registerModels`](#registermodels-optional)) |
| `enabledCategories` | string[] | ❌ | Non-chat model categories to enable (see [Model Category Filtering](#model-category-filtering)) |
| `enableAllCategories` | boolean | ❌ | Default: `false`. Enable all non-chat models |
| `anthropicModels` | string[] | ❌ | Default: `["claude-*"]`. Model ID patterns that use the Anthropic-native route (see [`anthropicModels`](#anthropicmodels-optional)) |
| `cacheBreakpointModels` | string[] | ❌ | Default: `[]`. Model ID patterns that stay on the OpenAI-compatible route but get prompt-cache breakpoints (see [`cacheBreakpointModels`](#cachebreakpointmodels-optional)) |
| `includeModels` | string[] | ❌ | Only models matching one of these patterns are registered. Unset registers all (see [`includeModels` / `excludeModels`](#includemodels--excludemodels-optional)) |
| `excludeModels` | string[] | ❌ | Default: `[]`. Models matching one of these patterns are not registered; wins over `includeModels` |
| `modelCapabilities` | object | ❌ | Default: `{}`. Capability corrections per model pattern (see [`modelCapabilities`](#modelcapabilities-optional)) |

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
"apiKey": "{file:~/.secrets/litellm-key}"
"apiKey": "{env:LITELLM_API_KEY}"
```

The plugin automatically injects this key into all OpenCode requests for models from this provider.

##### Secrets from files and environment variables

`baseUrl`, `apiKey`, the values of `providerOptions.headers` and the `providerOptions.tls`
fields may contain references, which follow OpenCode's own config rules:

| Reference | Replaced with |
|-----------|---------------|
| `{file:path}` | The file's content with leading and trailing whitespace removed. A relative path is relative to the directory of `server.json`; `~/` is your home directory. |
| `{env:VAR}` | The value of the environment variable `VAR` in the OpenCode process. |

A value can hold several references mixed with text, such as
`"https://{env:LITELLM_HOST}/{env:LITELLM_PATH}"` or `"{env:TEAM}-{file:token.txt}"`. Other fields
are not resolved. The plugin resolves references once at startup; restart OpenCode after changing
a file or variable.

Unlike OpenCode, which replaces a missing file or variable with an empty string, the plugin skips
an endpoint whose references cannot be resolved and logs which reference failed (not its value) to
`server.log`. Other endpoints still load.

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
- Avoid `litellm`: since v2.6 that is the ID of OpenCode's built-in LiteLLM provider. It takes over
  the provider when OpenCode finds a LiteLLM URL in its own config, in `LITELLM_BASE_URL` or
  `LITELLM_PROXY_URL`, or from `/connect`. For how the two compare, see
  [OpenCode's built-in LiteLLM provider](#opencodes-built-in-litellm-provider).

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

#### `registerModels` (optional)

Set to `false` to track only this key's budget for the sidebar and register no models. Use it when
OpenCode's built-in `litellm` provider serves the models of the same gateway, so they are not
listed twice (see [OpenCode's built-in LiteLLM provider](#opencodes-built-in-litellm-provider)).

```json
{
  "providerKey": "litellm-budget",
  "baseUrl": "https://litellm.example.com",
  "apiKey": "{env:LITELLM_API_KEY}",
  "registerModels": false
}
```

The budget shows for every provider on the same gateway:

- Requests through any provider whose base URL is this endpoint's `baseUrl` (with or without
  `/v1`) refresh the budget, as requests through the plugin's own providers do.
- In the `current` and `masked` sidebar modes, a selected model of such a provider shows the
  budgets of all endpoints on its gateway.

The budget is that of this endpoint's `apiKey`. When the built-in provider uses another key or a
browser sign-in, its spending is not part of it.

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
`baseURL` and `apiKey`. Timeouts are in milliseconds. `cacheTTL` and `cacheWarming` become the
provider's `settings.cache.ttl` and `settings.cache.warming`. `setCacheKey` is set once on
the provider as `compatibility.supportsPromptCacheKey`, and models on the Anthropic route
turn it off again. `headers` and `tls` apply to OpenCode's model requests and to the plugin's
own requests to the gateway (model discovery and budget polling).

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
| `cacheWarming` | boolean \| object | Keep-alive requests that stop the prompt cache from expiring between prompts (OpenCode v2.5+). `true`, or `{ "interval": "auto" \| "<duration>", "duration": "<duration>" }` with durations such as `"4 minutes"`. Overrides OpenCode's top-level `warming` for this endpoint. Every ping is a billed request. See [Cache warming](#cache-warming). |
| `headers` | object | Extra HTTP headers for every request to this endpoint, such as Cloudflare Access or gateway tokens. `Authorization` and `x-api-key` are rejected; the key always comes from `apiKey`. |
| `tls` | object | Client certificate for gateways that require mutual TLS (OpenCode v2.5+): `cert` and `key` as PEM text, usually `{file:path}`, and an optional `passphrase`. See [Mutual TLS](#mutual-tls). |

All fields are optional and omitted from the generated provider config when
not set.

##### Mutual TLS

```json
"providerOptions": {
  "tls": {
    "cert": "{file:client.pem}",
    "key": "{file:client.key}",
    "passphrase": "{env:LITELLM_KEY_PASSPHRASE}"
  }
}
```

Relative paths are relative to the directory of `server.json` (see
[Secrets from files and environment variables](#secrets-from-files-and-environment-variables)). An
endpoint whose certificate or key cannot be read, or is empty, is skipped. The plugin reads the
files once at startup; restart OpenCode after replacing them. OpenCode has
no setting for a custom CA, so the gateway's server certificate must be trusted by the system
(or by `NODE_EXTRA_CA_CERTS`).

##### Cache warming

OpenCode can send a short keep-alive request in an idle session so the prompt cache does not
expire before your next prompt. With `"interval": "auto"` (the default) it pings at 90% of the
cache lifetime: `cacheTTL`, or 4 minutes when unset. It stops after `duration` (default
`"30 minutes"`) without a real request, and does not warm at all when the cache outlives that
window, such as with `cacheTTL: "1h"`. Each ping reads the cached prefix and is billed like any
request, so warming pays off only when a cache write costs more than the pings that avoid it.
OpenCode's top-level `warming` setting turns it on for all providers; `cacheWarming: false`
turns it off for this endpoint.

#### `anthropicModels` (optional)

Glob patterns (`*` wildcard, case-insensitive) matched against model IDs.
Matching models use OpenCode's Anthropic-native Messages route (`/v1/messages`)
instead of the OpenAI-compatible chat route. The Anthropic route also wins over the Responses
route (see [Responses API models](#responses-api-models)). They stay under the same provider,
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

Models whose LiteLLM metadata lists `cache_control` among `supported_openai_params` get
breakpoints without a pattern. LiteLLM lists it for its Anthropic and Azure AI providers, which
accept the markers. Claude on Bedrock or Vertex accepts them too but is not listed, so a model
whose deployment's upstream model (`litellm_params.model`) contains `claude` gets them as well.
Use this option for other models. Models on the [Responses route](#responses-api-models)
never get breakpoints: the Responses API caches by prefix.

#### `includeModels` / `excludeModels` (optional)

Glob patterns, matched like `anthropicModels`, that decide which models of the gateway this
endpoint registers. A model is registered when it matches `includeModels` (or that is unset) and
matches no `excludeModels` pattern. Use them to split one gateway into several providers, for
example one endpoint per key with different model sets:

```json
{ "providerKey": "litellm-prod", "includeModels": ["prod/*"], "excludeModels": ["*-canary"] }
```

Filtered models are not registered at all, unlike non-chat categories, which are registered but
disabled. An empty `includeModels` list registers nothing.

#### `modelCapabilities` (optional)

Corrections for capabilities LiteLLM reports wrongly or not at all, keyed by model pattern.
Each value may set `tools` (boolean), `temperature` (boolean), and `input` / `output` (arrays of
`text`, `image`, `audio`, `video`, `pdf`); they replace what the plugin derived from LiteLLM.
When several patterns match a model, later entries override earlier ones field by field.

```json
"modelCapabilities": {
  "gpt-*": { "temperature": false },
  "my-vision-alias": { "input": ["text", "image"] }
}
```

Prefer fixing the metadata on the gateway (`model_info` in the LiteLLM config) when you operate
it: that fixes every client.

#### Model metadata from LiteLLM

The plugin builds each model from `/public/model_hub` and `/v1/model/info`. Besides limits,
costs and modalities it reads:

- **Name**: `model_info.display_name` when the gateway operator set one, otherwise the model ID.
- **Temperature**: when LiteLLM lists the model's `supported_openai_params`, the model is marked
  as accepting `temperature` or not. OpenCode then drops a configured temperature for models that
  reject it, such as OpenAI's o-series. Without the list the support stays unknown and OpenCode
  sends what the agent sets.
- **Reasoning-effort variants**: `supported_reasoning_efforts` from the model hub, which LiteLLM
  resolves per deployment and intersects across the model group. Older LiteLLM versions do not
  report it; then the plugin resolves the `supports_<level>_reasoning_effort` flags with
  LiteLLM's rules (`medium`/`high` always, `minimal`/`low` unless turned off, other levels only
  when turned on, an explicit `reasoning_effort_levels` list wins).
- **Several deployments under one model name**: LiteLLM may send a request to any of them, so
  the plugin registers what all of them can do. A capability (tools, image or PDF input,
  reasoning) counts only when every deployment reports it, the token limits are the smallest,
  and supported parameters and effort levels are those every deployment lists. Costs are the
  highest, so the budget display never understates spending. LiteLLM's model hub merges the
  other way (a capability of any deployment, the largest limits), so it is only the fallback
  for values `/v1/model/info` does not report.
- **Family and release date** from [models.dev](https://models.dev), which LiteLLM does not
  report. The plugin looks up the deployment's upstream model (`litellm_params.model`, such as
  `bedrock/anthropic.claude-sonnet-4-5-20250929-v1:0`) and then the model name in the catalog
  the provider prefix names and in the model makers' catalogs, as OpenCode's built-in gateways
  do. OpenCode keys behavior on the family: Claude models with a context window above 432k are
  capped at 432,000 tokens so they compact near 367k (OpenCode v2.6+; when you want the full
  window, [read here](#claude-context-cap)), Gemini and DeepSeek models
  wait longer for response headers, and some families get their own system prompt. A model
  that matches no catalog entry, such as an alias whose deployment hides its upstream model,
  keeps no family.

#### OpenCode's built-in LiteLLM provider

OpenCode v2.6 enables its own `litellm` provider by default. It appears once OpenCode finds a
LiteLLM URL: in its own config (`providers.litellm`), in `LITELLM_BASE_URL` or
`LITELLM_PROXY_URL`, or from `/connect`.

| | OpenCode built-in `litellm` | oclitellmac |
|---|---|---|
| Setup | Nothing to install: a URL plus a key or sign-in | Install the plugin and write `server.json` |
| Proxies | One, as the provider `litellm` | Several, each its own provider with its own key and options |
| Authentication | API key (`/connect`, `LITELLM_API_KEY`, config), browser sign-in (LiteLLM v1.99.0+) with token renewal, company sign-in (`identities`) | API key in `server.json`, inline or as `{file:}`/`{env:}` |
| Model list | `/v1/model/info`, refreshed while OpenCode runs and after key or config changes | `/public/model_hub` and `/v1/model/info` at startup; restart for new models; cached list when the proxy is unreachable |
| Model types | Chat only | Chat, plus image, speech, transcription and embedding models as opt-in categories |
| Request route | Chat Completions for every model | Anthropic Messages for Claude (`anthropicModels`), Responses for `mode: "responses"` models, Chat Completions for the rest |
| Reasoning variants | OpenCode's own effort tables when LiteLLM reports reasoning | Effort levels as LiteLLM resolves them per deployment; Claude thinking variants |
| Temperature | Left to OpenCode's default | Off for models LiteLLM says reject it (such as OpenAI's o-series) |
| Prompt-cache breakpoints | Models whose upstream model contains `claude` | The same, plus `supported_openai_params` and `cacheBreakpointModels`; Claude on the Anthropic route always |
| Load-balanced models, family, costs | What every deployment supports, family from models.dev, first deployment's cost | What every deployment supports, family from models.dev, highest cost |
| Filtering and overrides | Model entries in OpenCode's config | `includeModels`/`excludeModels`, `modelCapabilities`, categories |
| Provider settings | Everything OpenCode's provider config offers | The `providerOptions` listed above |
| Budget display | No | TUI sidebar with spend and limit per key |

**Use the built-in provider** when you use one proxy, only need chat models and want OpenCode to
handle the sign-in, including browser and company sign-in, or want new models to appear without
a restart.

**Use oclitellmac** when you use several proxies or keys, want to see your budget, use Claude
models (native thinking variants and prompt caching on the Anthropic route), OpenAI `-pro` or
Codex models (reasoning kept between turns on the Responses route), or models that reject a
temperature, or need image, speech or transcription models.

Don't point both at the same proxy: every model would be listed twice. Give the plugin's
endpoints a `providerKey` other than `litellm` in any case.

#### Claude context cap

Since OpenCode v2.6, Claude models with a context window above 432,000 tokens are capped at
432,000, on every provider. Sessions then compact automatically near 367,000 tokens instead of
running toward the full window (1M for long-context Claude models), which keeps the cost
per step down. The cap applies to models whose family starts with `claude`; the plugin takes the
family from models.dev (see [Model metadata from LiteLLM](#model-metadata-from-litellm)).

To keep the full window, turn off OpenCode's internal plugin `opencode.provider.claude-context-caps`
in OpenCode's server config `~/.config/opencode/opencode.jsonc` (or a project's `opencode.json`).
Add the entry to the `plugins` list, after the entries that are already there:

```jsonc
{
  "plugins": [
    // ... your existing entries, such as oclitellmac, stay as they are
    "-opencode.provider.claude-context-caps"
  ]
}
```

- The leading `-` removes the plugin with that ID. The list is applied in order, so a later
  entry that enables plugins again (`"*"` or `"opencode.*"`) would undo it.
- It belongs in the server config, not in `cli.json`.
- Restart OpenCode afterwards. The setting affects every provider, not only oclitellmac.
- `"-opencode.provider.openai-context-caps"` turns off OpenAI's cap the same way. On every
  provider it caps GPT models (family or ID starting with `gpt`) whose price rises above a
  context size at that size. oclitellmac reports such a price step at 200,000 tokens when
  LiteLLM lists a higher price for long contexts, so those models get a 200,000-token window.

#### Responses API models

Models LiteLLM reports with `mode: "responses"` (for example OpenAI's `-pro` and Codex models)
use OpenCode's Open Responses route (`@opencode/ai/providers/openai-compatible/responses`,
`<baseUrl>/v1/responses`) instead of Chat Completions. LiteLLM would bridge Chat Completions to
the Responses API for them, but the bridge does not carry reasoning between turns; the Responses
route sends it back encrypted (`store: false`). Models on the Anthropic route stay there.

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

Budgets are fetched as soon as OpenCode starts the plugin, without waiting for model discovery,
and then:

- every `budgetPollInterval` seconds for a key used in the last 30 minutes, every tenth interval
  for the others;
- right after a request (at most once per 10 seconds per key) through the endpoint's provider or
  any other provider on the same gateway, such as OpenCode's built-in `litellm`. Requests to other
  gateways do not refresh it.

Budget files of endpoints removed from the config or disabled are deleted at startup, so the
sidebar shows no stale keys.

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

### Speech, Transcription and Embedding Models

Enabled `audio_speech`, `transcription` and `embedding` models are registered with OpenCode's
`speech`, `transcription` and `embedding` model types and the matching
`@opencode/ai/providers/openai-compatible/*` entrypoints, which call LiteLLM's
`/v1/audio/speech`, `/v1/audio/transcriptions` and `/v1/embeddings`. They stay out of the chat
model picker. Speech and transcription models serve OpenCode's experimental generate API
(OpenCode v2.6+); nothing in OpenCode uses embedding models yet. Earlier plugin versions
registered these categories as chat models, which could not answer chat requests.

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

# oclitellmac

**OpenCode LiteLLM Auto-Config** - Unified plugin for automatic LiteLLM proxy configuration and budget tracking.

## What It Does

The `oclitellmac` plugin provides seamless integration with LiteLLM proxy endpoints for OpenCode. It automatically discovers models, injects them as OpenCode providers, and displays real-time budget tracking in the sidebar — all with zero manual configuration.

The plugin combines server and TUI functionality: the server plugin fetches models and polls budget data, writing everything to local files; the TUI plugin reads those files and displays budget information with zero network overhead.

## Features

### Server Plugin
- 🔗 **Zero-config, multiple endpoints** - Configure several LiteLLM proxies without editing `opencode.json`
- 🔑 **Automatic authentication** - API keys in the plugin config, inline or as `{file:}`/`{env:}` references
- 📊 **Model discovery** - Fetches models from LiteLLM `/public/model_hub` and `/v1/model/info`
- 🎯 **Smart model filtering** - Disables non-chat models by default; include/exclude patterns and per-model capability fixes
- 💾 **Smart caching** - Falls back to cached data if endpoints are unreachable
- 🤖 **Anthropic-native route** - Claude models use the Anthropic route by default (`anthropicModels`)
- 🎚️ **Accurate model metadata** - Reasoning variants, temperature support, prompt-cache breakpoints and the Responses route follow what LiteLLM reports; load-balanced models get only what every deployment supports; model families come from models.dev
- 🔐 **Gateway access** - Custom headers and mutual-TLS client certificates (OpenCode 2.5+)
- 🖼️ **Image generation** - Enabled `image_generation` models power OpenCode's `image_generate` tool (OpenCode 2.2+)
- 💰 **Budget tracking** - Monitors usage via `/key/info` endpoint

### TUI Plugin
- 📊 **Real-time budget display** - Shows spend, limit, and remaining budget
- 🔄 **File-based updates** - Reads cached data from server plugin
- ⚡ **Instant updates** - File watcher detects changes immediately
- 🎨 **Color-coded alerts** - Green (healthy), yellow (warning), red (danger)
- 📦 **Multiple providers** - Displays all configured LiteLLM endpoints
- 🚫 **No API calls** - Zero network overhead, reads local files only

## TUI Display

The TUI plugin adds a "Key Info" section to the OpenCode sidebar:

### Provider Card Example

```
┌─────────────────────────┐
│ LiteLLM Production      │
│ ████████████░░░░░░░░    │
│ $45.67 / $100.00        │
│ 45.7% used              │
│ $54.33 remaining        │
│ Resets in 15d (monthly) │
│ Fetched 5/11/26, 2:45PM │
└─────────────────────────┘
```

### Color Coding

Budget usage is color-coded for quick visual status:

- 🟢 **Green** (< 75% used) - Healthy, plenty of budget remaining
- 🟡 **Yellow** (75-90% used) - Warning, approaching limit
- 🔴 **Red** (> 90% used) - Danger zone, budget nearly exhausted

### Timestamp Display

- Displays absolute timestamps in local timezone
- Format: "5/11/2026, 2:45:23 PM"
- No periodic UI refresh needed (timestamps are static)

## Requirements

- OpenCode v2
- LiteLLM proxy endpoint(s)

## Installation

Requires OpenCode v2 and a plugin release built for it (0.6.0 or later; the 0.4.0 release is a V1 build). Install from npm:

```bash
opencode plugin add oclitellmac
```

This registers the plugin in the global OpenCode config (`~/.config/opencode/opencode.jsonc`); the TUI entry is loaded automatically. After installation, configure the server plugin (see Configuration section below) and restart OpenCode.

## Configuration

Create a configuration file at `~/.config/oclitellmac/server.json` with your LiteLLM endpoint(s).

### Minimal Configuration

```json
{
  "endpoints": [
    {
      "baseUrl": "https://your-litellm-proxy.example.com",
      "apiKey": "sk-your-api-key",
      "providerKey": "my-litellm",
      "providerName": "My LiteLLM Proxy",
      "enabled": true
    }
  ]
}
```

The `providerName` field is optional but recommended — it controls the display name shown in the OpenCode model picker and TUI sidebar. If omitted, the plugin auto-formats the `providerKey` (e.g., `my-litellm` → `My Llm`).

### Full Configuration Example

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
- **Options**: 30s timeout, poll budget every 60s, fall back to cache if unreachable

### Configuration File Location

| Platform | Default Path |
|----------|--------------|
| Linux | `~/.config/oclitellmac/server.json` |
| macOS | `~/.config/oclitellmac/server.json` |
| Windows | `C:\Users\<username>\.config\oclitellmac\server.json` |

On Linux, you can override the default path using the `XDG_CONFIG_HOME` environment variable.

### State Directory

The plugin writes cached data and budget information to:

| Platform | Default Path |
|----------|--------------|
| Linux | `~/.local/state/oclitellmac/` |
| macOS | `~/.local/state/oclitellmac/` |
| Windows | `C:\Users\<username>\.local\state\oclitellmac\` |

On Linux, you can override the default path using the `XDG_STATE_HOME` environment variable.

## Troubleshooting

Logs are written to `~/.local/state/oclitellmac/server.log`. See the `docs/TROUBLESHOOTING.md` file in the [project repository](https://github.com/maggu2810/oclitellmac) for common issues and solutions.

## OpenCode's Built-in LiteLLM Provider

OpenCode 2.6 and later include a LiteLLM provider of their own. When deciding between it and
this plugin, or using it together with this plugin's budget sidebar, [read here](https://github.com/maggu2810/oclitellmac/blob/main/docs/BUILTIN-LITELLM-COMPARISON.md).

## Further Documentation

Full documentation including installation guide, configuration reference, path strategy, and development guide is available in the `docs/` directory of the project repository at https://github.com/maggu2810/oclitellmac.

## License

MIT

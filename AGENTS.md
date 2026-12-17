# oclitellmac - OpenCode LiteLLM Auto-Config

Unified plugin combining server and TUI functionality for LiteLLM integration.

## Overview

- **Entry Points**: `oclitellmac/server` (provider injection), `oclitellmac/tui` (sidebar display)
- **Purpose**: Auto-discovery and configuration of LiteLLM models with budget tracking
- **Architecture**: Producer-consumer (server writes → TUI reads, no TUI API calls)

## Critical Constants

- **Config**: `~/.config/oclitellmac/server.json` (XDG-compliant, see docs/PATH-STRATEGY.md)
- **State**: `~/.local/state/oclitellmac/` (providers cache, budget data)
- **Target**: OpenCode v2 (`@opencode/plugin`, `setup(ctx)` module shape)
- **Installation**: When registering the plugin or debugging load errors, read [docs/opencode-plugin-cli.md](docs/opencode-plugin-cli.md)

## Features

- Multiple LiteLLM endpoints as separate providers
- Smart caching with fallback when endpoints unreachable
- Automatic authentication injection (no OpenCode auth store needed); `{file:}`/`{env:}` references for keys, URLs, headers and TLS material
- Category filtering (non-chat models blacklisted by default)
- Real-time budget display in sidebar
- Cross-platform XDG path support (Linux/macOS/Windows)
- Reasoning-effort variants from LiteLLM's resolved `supported_reasoning_efforts` (flag fallback for older gateways)
- Optional provider-level options (timeout, chunkTimeout, headerTimeout, encoding, setCacheKey, cacheTTL, cacheWarming, headers, tls)
- LiteLLM `mode: "responses"` models use the Open Responses route; temperature support and `cache_control` breakpoints come from `supported_openai_params`
- Per-endpoint `includeModels`/`excludeModels` and `modelCapabilities` overrides
- Enabled `image_generation` models become OpenCode image models (built-in `image_generate` tool); enabled speech, transcription and embedding models get their own model types
- Deployments sharing a model name merge to what all of them support; family and release date come from models.dev (Claude context cap, family-specific timeouts and prompts)
- Claude models use the Anthropic-native route by default (`anthropicModels`); for config, [read here](docs/CONFIGURATION.md); for design, [read here](server/ARCHITECTURE.md)

## File Reading Instructions

When checking which commit/tag of opencode or the reference LiteLLM plugins (BlakeHastings, yuseferi) this plugin was last verified against, [read here](../../docs/litellm-integration/source-map.md)

For AGENTS.md conventions and token cost optimization:
Read @docs/agents-file-conventions.md

For documentation structure and README.md regeneration instructions:
Read @docs/docu-handling.md

When working on code or understanding import conventions and development setup:
Read @docs/DEVELOPMENT.md

When registering the plugin or understanding OpenCode plugin CLI commands, spec formats and config files:
Read @docs/opencode-plugin-cli.md

When understanding path management (XDG compliance, cross-platform):
Read @docs/PATH-STRATEGY.md

When configuring server plugin endpoints or understanding configuration options:
Read @docs/CONFIGURATION.md

When comparing oclitellmac with OpenCode's built-in LiteLLM provider, [read here](docs/BUILTIN-LITELLM-COMPARISON.md)

When working on server plugin field mapping or LiteLLM API integration:
Read @server/README.md (includes field mapping priority and LiteLLM compatibility)

When understanding server architecture or pipeline stages:
Read @server/ARCHITECTURE.md

When implementing server features or fixing bugs:
Read @server/IMPLEMENTATION.md

When testing or verifying server functionality:
Read @server/VERIFICATION.md

When working on TUI components or file watching:
Read @tui/README.md

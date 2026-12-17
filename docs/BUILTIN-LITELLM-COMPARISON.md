# OpenCode's Built-in LiteLLM Provider and oclitellmac

OpenCode enables its own `litellm` provider by default since v2.6. This page compares it with
oclitellmac and says when to use which, or both.

## Compared versions

| Project | Version | Commit | Date |
|---|---|---|---|
| OpenCode | `v2.6.0` | [`9399e28e`](https://github.com/anomalyco/opencode/commit/9399e28ed575268f8fedd04d790b7c32c0352b54) | 2026-12-17 |
| oclitellmac | `0.13.0` (development version) | [`6823c00e`](https://github.com/maggu2810/oclitellmac/commit/6823c00efca7209960d7dfc5861322b44154329c) | 2026-12-17 |

The OpenCode side was read from `packages/core/src/plugin/provider/litellm.ts`, `discovery.ts`
and `gateway.ts`. When either project changes, re-check these sources and update this table.

## How the built-in provider starts

The built-in provider appears once OpenCode finds a LiteLLM URL: in its own config
(`providers.litellm`), in `LITELLM_BASE_URL` or `LITELLM_PROXY_URL`, or from `/connect`. Its
provider ID is `litellm`, so give oclitellmac endpoints another `providerKey`; otherwise the
built-in provider takes the endpoint's provider over.

## Comparison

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
| Load-balanced models | What every deployment supports, smallest limits | The same |
| Family and release date | From models.dev | From models.dev |
| Costs | First deployment's input, output and cache prices | Highest price across deployments, one tier per LiteLLM context-price threshold |
| Filtering and overrides | Model entries in OpenCode's config | `includeModels`/`excludeModels`, `modelCapabilities`, categories |
| Provider settings | Everything OpenCode's provider config offers | The `providerOptions` oclitellmac documents |
| Budget display | No | TUI sidebar with spend and limit per key, also for the built-in provider (see below) |

## When to use which

**Use the built-in provider** when you use one proxy, only need chat models and want OpenCode to
handle the sign-in, including browser and company sign-in, or want new models to appear without
a restart.

**Use oclitellmac** when you use several proxies or keys, use Claude models (native thinking
variants and prompt caching on the Anthropic route), OpenAI `-pro` or Codex models (reasoning
kept between turns on the Responses route), or models that reject a temperature, or need image,
speech or transcription models.

**Use both** when the built-in provider serves your models and you want oclitellmac's budget
sidebar: configure the gateway as an oclitellmac endpoint with `registerModels: false`. The
plugin then registers no models, so nothing is listed twice, and only tracks the key's budget:

- It is fetched at startup and polled like any other endpoint's budget.
- Requests through the built-in provider refresh it, because they go to the same gateway.
- With a model of the built-in provider selected, the `current` and `masked` sidebar modes show
  it.

The budget shown is that of the endpoint's `apiKey`. When the built-in provider signs in with
another key or through the browser, its spending is not included.

Without `registerModels: false`, pointing both at the same proxy lists every model twice.

For the configuration fields, when setting up an endpoint, [read here](CONFIGURATION.md).

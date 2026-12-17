import type { Model, Provider } from "@opencode/plugin"
import type { Thinking } from "./map"

type AnyRecord = Record<string, any>

// Not `anthropic-compatible`: OpenCode binaries before v2.1 did not bundle it, and plugins can only load bundled packages.
export const ANTHROPIC_PACKAGE = "@opencode/ai/providers/anthropic"
export const IMAGES_PACKAGE = "@opencode/ai/providers/openai-compatible/images"
// Open Responses at the provider's baseURL, run stateless with encrypted reasoning carried between turns.
// Not `@opencode/ai/providers/openai/responses`, which adds OpenAI-only defaults for gpt-5 model IDs.
export const RESPONSES_PACKAGE = "@opencode/ai/providers/openai-compatible/responses"

/**
 * Non-chat model types OpenCode registers apart from the chat picker, with the openai-compatible
 * entrypoint for LiteLLM's matching OpenAI route. Speech and transcription models serve OpenCode's
 * generate API (v2.6+); nothing in OpenCode uses embedding models yet.
 */
export const MEDIA_TYPES = {
  speech: { package: "@opencode/ai/providers/openai-compatible/speech", input: ["text"], output: ["audio"] },
  transcription: {
    package: "@opencode/ai/providers/openai-compatible/transcriptions",
    input: ["audio"],
    output: ["text"],
  },
  embedding: { package: "@opencode/ai/providers/openai-compatible/embeddings", input: ["text"], output: ["text"] },
} as const
export type MediaType = keyof typeof MEDIA_TYPES

/** Capability corrections from `modelCapabilities` (config.ts). */
export interface CapabilityOverride {
  tools?: boolean
  temperature?: boolean
  input?: string[]
  output?: string[]
}

const ADAPTIVE_THINKING = { type: "adaptive", display: "summarized" }
const ANTHROPIC_OUTPUT_TOKEN_MAX = 32_000
const MIN_THINKING_BUDGET = 1_024

export interface ModelOptions {
  enabled: boolean
  /** Image-generation model: OpenCode serves it through its image tool instead of the chat picker. */
  image?: boolean
  /** Speech, transcription or embedding model, registered with that type instead of as a chat model. */
  media?: MediaType
  /** Use the Anthropic-native Messages route for this model. */
  anthropic: boolean
  /**
   * The provider sets `supportsPromptCacheKey` for all its models; Anthropic-route models turn it off
   * again, because `prompt_cache_key` is an OpenAI field.
   */
  providerSetsCacheKey?: boolean
  /** OpenAI-compatible route only: send Anthropic-style `cache_control` breakpoints. */
  cacheBreakpoints?: boolean
  /** Applied last, on top of what LiteLLM reports. */
  capabilities?: CapabilityOverride
}

/** Convert a LiteLLM-derived model entry (see build.ts) into a V2 `Model.Info`. */
export function toModelInfo(providerKey: string, entry: AnyRecord, options: ModelOptions): Model.Info {
  const image = options.image === true
  const media = image ? undefined : options.media
  const special = image || media !== undefined
  const anthropic = options.anthropic && !special
  // LiteLLM serves `mode: "responses"` models through the Responses API; calling it directly keeps
  // encrypted reasoning across turns, which LiteLLM's Chat Completions bridge drops.
  const responses = entry.responses === true && !special && !anthropic
  // LiteLLM reports `cache_control` support on Chat Completions; the Responses route caches by prefix.
  const breakpoints = !responses && !special && (options.cacheBreakpoints === true || entry.cache_control === true)
  const id = entry.id as Model.ID
  const cost = entry.cost as AnyRecord | undefined
  // `tiers` since 0.13; model lists cached by older versions carry one `context_over_200k` tier.
  const legacy = cost?.context_over_200k as AnyRecord | undefined
  const tiers: AnyRecord[] = Array.isArray(cost?.tiers) ? cost.tiers : legacy ? [{ size: 200_000, cache_read: cost?.cache_read, cache_write: cost?.cache_write, ...legacy }] : []
  // Without a cache price, cached tokens are priced as input, so spending is never understated.
  const cache = (source: AnyRecord) => ({
    read: source.cache_read ?? source.input,
    write: source.cache_write ?? source.input,
  })
  const limit = entry.limit
    ? { context: entry.limit.context, input: entry.limit.input, output: entry.limit.output }
    : { context: 200_000, output: 32_000 }

  return {
    id,
    modelID: id,
    providerID: providerKey as Provider.ID,
    name: entry.name ?? entry.id,
    ...(image
      ? { type: "image", package: IMAGES_PACKAGE }
      : media
      ? { type: media, package: MEDIA_TYPES[media].package }
      : anthropic
      ? {
          package: ANTHROPIC_PACKAGE,
          ...(options.providerSetsCacheKey ? { compatibility: { supportsPromptCacheKey: false } } : {}),
        }
      : responses
        ? { package: RESPONSES_PACKAGE }
        : breakpoints
          ? { compatibility: { cacheFormat: "anthropic" as const } }
          : {}),
    capabilities: media
      ? { tools: false, input: [...MEDIA_TYPES[media].input], output: [...MEDIA_TYPES[media].output], ...options.capabilities }
      : {
          tools: entry.tool_call === true,
          input: entry.modalities?.input ?? ["text"],
          output: image ? ["image"] : (entry.modalities?.output ?? ["text"]),
          ...(typeof entry.temperature === "boolean" ? { temperature: entry.temperature } : {}),
          ...options.capabilities,
        },
    variants: special
      ? []
      : anthropic
      ? anthropicVariants(entry.thinking, limit.output)
      : Object.keys(entry.variants ?? {}).map((effort) => ({
          id: effort as Model.VariantID,
          settings: { reasoningEffort: effort },
        })),
    time: { released: 0 },
    cost: cost
      ? [
          { input: cost.input, output: cost.output, cache: cache(cost) },
          ...tiers.map((tier) => ({
            tier: { type: "context" as const, size: tier.size as number },
            input: tier.input,
            output: tier.output,
            cache: cache(tier),
          })),
        ]
      : [],
    status: entry.status ?? "active",
    enabled: options.enabled,
    limit,
  }
}

function anthropicVariants(thinking: Thinking | undefined, outputLimit: number): Model.Info["variants"] {
  if (thinking === undefined) return []
  if (thinking.mode === "adaptive")
    return thinking.efforts.map((effort) => ({
      id: effort as Model.VariantID,
      settings: { thinking: ADAPTIVE_THINKING, effort },
    }))
  const maximum = Math.min(ANTHROPIC_OUTPUT_TOKEN_MAX, outputLimit) - 1
  if (maximum <= 0) return []
  const high = Math.min(Math.max(MIN_THINKING_BUDGET, Math.floor((maximum + 1) / 2)), maximum)
  return [
    { id: "high" as Model.VariantID, settings: { thinking: { type: "enabled", budgetTokens: high } } },
    { id: "max" as Model.VariantID, settings: { thinking: { type: "enabled", budgetTokens: maximum } } },
  ]
}

import { z } from "zod"
import { readFile } from "fs/promises"
import { getConfigPath } from "./paths"
import type { Category } from "./categorize"

// Valid non-chat category names
const CategorySchema = z.enum([
  "embedding",
  "audio_speech",
  "transcription",
  "image_generation",
  "video_generation",
  "ocr",
  "ranking",
  "router",
])

const TlsSchema = z
  .object({
    cert: z.string().min(1).optional(),
    certFile: z.string().min(1).optional(),
    key: z.string().min(1).optional(),
    keyFile: z.string().min(1).optional(),
    passphrase: z.string().optional(),
  })
  .strict()
  .refine((tls) => (tls.cert === undefined) !== (tls.certFile === undefined), "Set exactly one of cert and certFile")
  .refine((tls) => (tls.key === undefined) !== (tls.keyFile === undefined), "Set exactly one of key and keyFile")

const ModelPatternSchema = z.string().regex(/^[\w.*:/@-]+$/, "Invalid model pattern")

// Capability fields of OpenCode's `Model.Info.capabilities` that can be corrected per model.
const CapabilityOverrideSchema = z
  .object({
    tools: z.boolean().optional(),
    temperature: z.boolean().optional(),
    input: z.array(z.enum(["text", "image", "audio", "video", "pdf"])).optional(),
    output: z.array(z.enum(["text", "image", "audio", "video", "pdf"])).optional(),
  })
  .strict()

// Additional OpenCode provider `options.*` fields forwarded verbatim into
// the injected provider's `options` block, alongside `baseURL` / `apiKey`.
// See OpenCode's ProviderConfig schema
// (packages/core/src/v1/config/provider.ts) and
// docs/litellm-integration/field-coverage-comparison.md §1 for field
// semantics.
const ProviderOptionsSchema = z.object({
  // Milliseconds. `false` disables the timeout entirely.
  timeout: z.union([z.number(), z.literal(false)]).optional(),
  // Milliseconds between streamed SSE chunks before aborting. `false` disables it.
  chunkTimeout: z.union([z.number(), z.literal(false)]).optional(),
  // Milliseconds to wait for response headers. `false` disables it.
  headerTimeout: z.union([z.number(), z.literal(false)]).optional(),
  // Marks every model of this provider as supporting a prompt cache key.
  setCacheKey: z.boolean().optional(),
  // Compression of JSON request bodies (OpenCode v2.1+). Only for gateways known to decode it.
  encoding: z.enum(["zstd", "gzip", "none"]).optional(),
  // Prompt-cache lifetime (OpenCode v2.2+), sent as given; OpenAI-route models without breakpoints get
  // prompt_cache_retention/prompt_cache_options, which older OpenAI models reject.
  cacheTTL: z.string().regex(/^\d+(ms|s|m|h|d)$/, "Invalid duration").optional(),
  // Keep-alive requests that stop the prompt cache from expiring (OpenCode v2.5+). Each ping is a billed request.
  // Overrides OpenCode's top-level `warming` for this endpoint's models.
  cacheWarming: z
    .union([
      z.boolean(),
      z
        .object({
          // "auto" (OpenCode default: 90% of cacheTTL, or 4 minutes) or a duration such as "4 minutes".
          interval: z.string().min(1).optional(),
          // How long after the last request a session is kept warm, such as "30 minutes".
          duration: z.string().min(1).optional(),
        })
        .strict(),
    ])
    .optional(),
  // Extra HTTP headers for every request to this endpoint, including the plugin's own discovery and budget requests.
  // `Authorization` and `x-api-key` are refused: the key comes from `apiKey`.
  headers: z
    .record(z.string())
    .refine(
      (headers) => !Object.keys(headers).some((name) => ["authorization", "x-api-key"].includes(name.toLowerCase())),
      "Set the key with apiKey, not headers",
    )
    .optional(),
  // Client certificate for gateways that require mutual TLS (OpenCode v2.5+). PEM text or a file path for each part.
  tls: TlsSchema.optional(),
})

// Endpoint configuration schema
export const EndpointConfigSchema = z.object({
  baseUrl: z.string(),
  apiKey: z.string(),
  providerKey: z.string(),
  providerName: z.string().optional(),
  enabled: z.boolean().optional().default(true),
  enabledCategories: z.array(CategorySchema).optional(),
  enableAllCategories: z.boolean().optional().default(false),
  providerOptions: ProviderOptionsSchema.optional(),
  // Glob patterns (`*` only) matched against model IDs. Matching models use the
  // Anthropic-native Messages route instead of the OpenAI-compatible one.
  anthropicModels: z.array(ModelPatternSchema).optional().default(["claude-*"]),
  // Glob patterns for models that stay on the OpenAI-compatible route but get Anthropic-style
  // cache_control breakpoints (`compatibility.cacheFormat: "anthropic"`). Models matching
  // `anthropicModels` already get breakpoints and are not affected. Models whose LiteLLM
  // `supported_openai_params` list `cache_control` get them without a pattern.
  cacheBreakpointModels: z.array(ModelPatternSchema).optional().default([]),
  // Only models matching one of these patterns are registered. Unset registers all.
  includeModels: z.array(ModelPatternSchema).optional(),
  // Models matching one of these patterns are not registered; wins over includeModels.
  excludeModels: z.array(ModelPatternSchema).optional().default([]),
  // Capability corrections keyed by model pattern, applied after LiteLLM's metadata. When several
  // patterns match, later entries override earlier ones field by field.
  modelCapabilities: z.record(ModelPatternSchema, CapabilityOverrideSchema).optional().default({}),
})

// Server configuration schema
export const ServerConfigSchema = z.object({
  endpoints: z.array(EndpointConfigSchema),
  options: z.object({
    timeout: z.number().optional().default(30),
    budgetPollInterval: z.number().optional().default(60),
    fallbackToCache: z.boolean().optional().default(true),
    // Logs only counts and hashes of outgoing requests, to diagnose prompt-cache misses.
    cachePrefixDiagnostics: z.boolean().optional().default(false),
    // Logs a line for every budget refresh (one per endpoint and minute, plus one per prompt).
    budgetUpdateDiagnostics: z.boolean().optional().default(false),
    // Settings of the sidebar plugin, which reads them from this file.
    tui: z
      .object({
        // Lowest level written to ~/.local/state/oclitellmac/log/tui. `debug` also logs every budget reload.
        logLevel: z.enum(["error", "warn", "info", "debug"]).optional().default("warn"),
        // What the sidebar shows at startup. The /budget command changes it while OpenCode runs.
        sidebarMode: z.enum(["current", "all", "hidden", "masked"]).optional().default("current"),
      })
      .optional()
      .default({}),
  }).optional().default({}),
})

export type ServerConfig = z.infer<typeof ServerConfigSchema>
export type EndpointConfig = z.infer<typeof EndpointConfigSchema>

/**
 * Load server configuration from ~/.config/oclitellmac/server.json
 */
export async function loadConfig(): Promise<ServerConfig> {
  const configPath = getConfigPath()
  
  try {
    const content = await readFile(configPath, "utf-8")
    const data = JSON.parse(content)
    return ServerConfigSchema.parse(data)
  } catch (error) {
    throw new Error(
      `Failed to load config from ${configPath}: ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

/**
 * Export getConfigPath from paths module for convenience
 * (Re-exported to maintain backward compatibility if used elsewhere)
 */
export { getConfigPath } from "./paths"

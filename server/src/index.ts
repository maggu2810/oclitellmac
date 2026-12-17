import type { Model, Plugin, Provider } from "@opencode/plugin"
import path from "path"
import { loadConfig, getConfigPath } from "./config"
import { getStateDir } from "./paths"
import { ANTHROPIC_PACKAGE, RESPONSES_PACKAGE, toModelInfo, type MediaType } from "./toV2"
import { matchesAny } from "./match"
import { firstDivergence, summarizeRequest } from "./diagnostics"
import { randomUUID } from "crypto"
import { LiteLLMClient, groupByBaseUrl, normalizeBaseUrl, type ClientOptions, type ModelHubEntry } from "./fetch"
import { mergeCapabilities, resolveReferences, selectModels } from "./endpoint"
import { catalogFacts } from "./catalog"
import { transformModels } from "./transform"
import { buildBlacklist } from "./filter"
import type { Category } from "./categorize"
import { StateManager } from "./state"
import { BudgetTracker } from "./budget"
import { RotatingLog } from "./log"

/**
 * Format provider key into display name
 * Examples: "litellm-prod" → "Litellm Prod", "my-proxy" → "My Proxy"
 */
function formatProviderName(key: string): string {
  return key
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

const ALL_NON_CHAT: Category[] = [
  "embedding",
  "audio_speech",
  "transcription",
  "image_generation",
  "video_generation",
  "ocr",
  "ranking",
  "router",
]

const MAX_LOG_BYTES = 2 * 1024 * 1024
const FETCH_CONCURRENCY = 8

/** Run `fn` over `items` with at most `limit` in flight; results keep the input order. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

// LiteLLM categories registered with their own OpenCode model type when enabled (image_generation has its own option).
const MEDIA_CATEGORIES: Record<string, MediaType | undefined> = {
  audio_speech: "speech",
  transcription: "transcription",
  embedding: "embedding",
}

/**
 * oclitellmac-server plugin
 *
 * Automatically configures multiple LiteLLM proxy endpoints as OpenCode providers.
 * No manual opencode.json editing required.
 */
export default {
  id: "oclitellmac.server",
  async setup(ctx: Plugin.Context) {
    const logFile = path.join(getStateDir(), "server.log")
    const rotatingLog = new RotatingLog(logFile, MAX_LOG_BYTES)
    const log = (message: string) => {
      void rotatingLog.append(`${new Date().toISOString()} ${message}`)
    }

    const stateManager = new StateManager()
    await stateManager.ensureDirectories()

    const config = await loadConfig().catch((error) => {
      log(`Failed to load config: ${error instanceof Error ? error.message : String(error)}`)
      log(`Please create ${getConfigPath()} with your LiteLLM endpoint configuration`)
      return undefined
    })
    if (!config) return

    const { budgetPollInterval, fallbackToCache, timeout, cachePrefixDiagnostics, budgetUpdateDiagnostics } = config.options
    const budgetTracker = new BudgetTracker(stateManager, budgetPollInterval, log, budgetUpdateDiagnostics)
    type Endpoint = (typeof config.endpoints)[number]
    type Loaded = {
      entry: { info: Provider.Info; models: Model.Info[] }
      upstreams: Map<string, string | undefined>
    }

    // {env:} and {file:} references are resolved once; an endpoint whose references cannot be resolved is skipped.
    const configDir = path.dirname(getConfigPath())
    const clientOptions = new Map<string, ClientOptions>()
    const enabledEndpoints: Endpoint[] = []
    for (const configured of config.endpoints) {
      if (!configured.enabled) {
        log(`Skipping disabled endpoint: ${configured.providerKey}`)
        continue
      }
      const endpoint = await resolveReferences(configured, configDir).catch((error: unknown) => error as Error)
      if (endpoint instanceof Error) {
        log(`Skipping endpoint ${configured.providerKey}: ${endpoint.message}`)
        continue
      }
      const { headers, tls } = endpoint.providerOptions ?? {}
      clientOptions.set(endpoint.providerKey, { headers, tls })
      // The budget is tracked from the start, independent of model discovery, which can take a minute or fail.
      budgetTracker.startTracking(
        endpoint.providerKey,
        endpoint.providerName ?? formatProviderName(endpoint.providerKey),
        new LiteLLMClient(endpoint.baseUrl, endpoint.apiKey, timeout, { headers, tls }),
        normalizeBaseUrl(endpoint.baseUrl),
      )
      if (endpoint.registerModels) enabledEndpoints.push(endpoint)
      else log(`${endpoint.providerKey}: budget only (registerModels: false)`)
    }
    // Budget files of endpoints no longer configured would show stale data in the sidebar.
    await stateManager
      .pruneBudgetData(new Set(config.endpoints.filter((endpoint) => endpoint.enabled).map((endpoint) => endpoint.providerKey)))
      .catch((error: unknown) => log(`Failed to remove stale budget files: ${error instanceof Error ? error.message : String(error)}`))

    // /public/model_hub is identical for every endpoint of a gateway, so it is fetched once per base URL.
    const hubs = new Map<string, Promise<ModelHubEntry[]>>()
    for (const [baseUrl, group] of groupByBaseUrl(enabledEndpoints)) {
      const first = group[0]
      const hub = new LiteLLMClient(first.baseUrl, first.apiKey, timeout, clientOptions.get(first.providerKey)).fetchModelHub()
      hub.catch(() => {})
      hubs.set(baseUrl, hub)
    }

    const loadEndpoint = async (endpoint: Endpoint): Promise<Loaded | undefined> => {
      const transport = clientOptions.get(endpoint.providerKey) ?? {}
      const client = new LiteLLMClient(endpoint.baseUrl, endpoint.apiKey, timeout, transport)
      let models: Record<string, any> = {}
      let categories = new Map<string, Category>()

      try {
        log(`Fetching models for ${endpoint.providerKey} from ${endpoint.baseUrl}...`)
        const [hubEntries, infoMap] = await Promise.all([hubs.get(normalizeBaseUrl(endpoint.baseUrl))!, client.fetchModelInfo()])
        const result = transformModels(hubEntries, infoMap)
        models = result.models
        categories = result.categories
        await stateManager.saveProviderCache(endpoint.providerKey, {
          providerKey: endpoint.providerKey,
          baseUrl: endpoint.baseUrl,
          fetchedAt: Date.now(),
          models,
          categories: Object.fromEntries(categories),
        })
        log(`Loaded ${Object.keys(models).length} models for ${endpoint.providerKey}`)
      } catch (error) {
        log(
          `Failed to fetch models for ${endpoint.providerKey}: ${error instanceof Error ? error.message : String(error)}`,
        )
        const cached = fallbackToCache ? await stateManager.loadProviderCache(endpoint.providerKey) : undefined
        if (!cached?.models) {
          log(`No cached data available for ${endpoint.providerKey}`)
          return undefined
        }
        models = cached.models
        categories = new Map(Object.entries(cached.categories ?? {}))
        log(`Using cached data for ${endpoint.providerKey} (cached at: ${new Date(cached.fetchedAt).toISOString()})`)
      }

      const enabledCategories = new Set<Category>(
        endpoint.enableAllCategories ? ALL_NON_CHAT : ((endpoint.enabledCategories ?? []) as Category[]),
      )
      const disabled = new Set(buildBlacklist(categories, enabledCategories).map(([modelId]) => modelId))
      const name = endpoint.providerName ?? formatProviderName(endpoint.providerKey)
      const {
        setCacheKey,
        cacheTTL,
        cacheWarming,
        headers: _headers,
        tls: _tls,
        ...settingsOptions
      } = endpoint.providerOptions ?? {}
      const cache = {
        ...(cacheTTL ? { ttl: cacheTTL as Provider.CacheTTL } : {}),
        ...(cacheWarming !== undefined ? { warming: cacheWarming } : {}),
      }
      const selected = selectModels(Object.values(models), endpoint.includeModels, endpoint.excludeModels)
      if (selected.length < Object.keys(models).length)
        log(
          `${endpoint.providerKey}: ${Object.keys(models).length - selected.length} models filtered out by includeModels/excludeModels`,
        )

      return {
        upstreams: new Map(selected.map((entry) => [entry.id, entry.upstream])),
        entry: {
          info: {
            id: endpoint.providerKey as Provider.ID,
            name,
            activation: "enabled",
            package: "@opencode/ai/providers/openai-compatible",
            settings: {
              baseURL: `${endpoint.baseUrl.replace(/\/v1\/?$/, "").replace(/\/$/, "")}/v1`,
              apiKey: endpoint.apiKey,
              ...settingsOptions,
              ...(Object.keys(cache).length > 0 ? { cache } : {}),
              ...(transport.tls ? { tls: transport.tls } : {}),
            },
            ...(transport.headers ? { headers: transport.headers } : {}),
            ...(setCacheKey ? { compatibility: { supportsPromptCacheKey: true } } : {}),
          },
          models: selected.map((entry) =>
            toModelInfo(endpoint.providerKey, entry, {
              enabled: !disabled.has(entry.id),
              image: categories.get(entry.id) === "image_generation",
              media: MEDIA_CATEGORIES[categories.get(entry.id) as string],
              anthropic: matchesAny(entry.id, endpoint.anthropicModels),
              providerSetsCacheKey: setCacheKey,
              cacheBreakpoints: matchesAny(entry.id, endpoint.cacheBreakpointModels),
              capabilities: mergeCapabilities(entry.id, endpoint.modelCapabilities),
            }),
          ),
        },
      }
    }

    const loaded = await mapLimit(enabledEndpoints, FETCH_CONCURRENCY, loadEndpoint)
    const entries: Array<Loaded["entry"] & { upstreams: Loaded["upstreams"] }> = []
    loaded.forEach((result) => {
      if (result) entries.push({ ...result.entry, upstreams: result.upstreams })
    })

    log(`Provider injection complete: ${entries.length}/${enabledEndpoints.length} endpoints`)
    entries.forEach((entry) => {
      const count = (pkg: string) => entry.models.filter((model) => model.package === pkg).length
      log(
        `${entry.info.id}: ${count(ANTHROPIC_PACKAGE)}/${entry.models.length} models use the Anthropic route, ${count(RESPONSES_PACKAGE)} the Responses route`,
      )
    })

    // models.dev knows each model's family and release date, which LiteLLM does not report. OpenCode keys
    // behavior on the family (Claude's context cap, longer header timeouts, model-specific prompts), so it is
    // copied as OpenCode's own gateway discovery does.
    await ctx.provider.transform((editor) => {
      const lookup = (providerID: string) => editor.get(providerID)?.models
      for (const { upstreams, ...entry } of entries) {
        const models = entry.models.map((model) => {
          const facts = catalogFacts(lookup, [upstreams.get(model.id), model.id], entry.info.id)
          return {
            ...model,
            ...(facts.family ? { family: facts.family as Model.Info["family"] } : {}),
            ...(facts.released ? { time: { ...model.time, released: facts.released } } : {}),
          }
        })
        editor.add({ ...entry, models })
      }
    })

    await ctx.session.hook("model.request", (event) => {
      if (event.kind !== "primary") return
      // Also requests of other providers on the same gateway, such as OpenCode's built-in `litellm`.
      budgetTracker.refreshForRequest(event.model.providerID, event.baseURL).catch(() => {})
    })

    if (cachePrefixDiagnostics) {
      const previous = new Map<string, string[]>()
      await ctx.session.hook("http.request", async (event) => {
        if (event.kind !== "primary") return
        const body = await event.request.clone().json().catch(() => undefined)
        if (typeof body !== "object" || body === null) return
        const { block_hashes, ...summary } = summarizeRequest(body)
        const before = previous.get(event.sessionID)
        previous.set(event.sessionID, block_hashes)
        log(
          JSON.stringify({
            request_id: randomUUID(),
            provider: event.model.providerID,
            model: event.model.id,
            ...summary,
            first_divergence_index: before ? firstDivergence(before, block_hashes) : null,
          }),
        )
      })
    }

    return () => budgetTracker.stopAll()
  },
} satisfies Plugin.Plugin

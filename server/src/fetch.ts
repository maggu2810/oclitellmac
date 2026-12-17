/**
 * LiteLLM API client for fetching models and budget data
 */

export interface ModelHubEntry {
  model_group: string
  mode?: string
  supports_function_calling?: boolean
  supports_parallel_function_calling?: boolean
  supports_vision?: boolean
  supports_reasoning?: boolean
  input_cost_per_token?: number
  output_cost_per_token?: number
  max_input_tokens?: number
  max_output_tokens?: number
  cache_read_input_token_cost?: number
  cache_creation_input_token_cost?: number
  input_cost_per_token_above_128k_tokens?: number
  output_cost_per_token_above_128k_tokens?: number
  input_cost_per_token_above_200k_tokens?: number
  output_cost_per_token_above_200k_tokens?: number
  /**
   * Effort levels the whole model group accepts, resolved by LiteLLM from each deployment's
   * flags and intersected across the group. `null`/absent: unknown (older LiteLLM or no data);
   * `[]`: known to take none.
   */
  supported_reasoning_efforts?: string[] | null
  /** OpenAI request parameters the group accepts. LiteLLM defaults it to `[]`, so empty means unknown. */
  supported_openai_params?: string[] | null
}

export interface ModelInfoEntry {
  key?: string
  model_name?: string
  litellm_params?: Record<string, unknown>
  model_info?: {
    supports_function_calling?: boolean
    supports_vision?: boolean
    supports_reasoning?: boolean
    supports_audio_input?: boolean
    supports_pdf_input?: boolean
    supports_audio_output?: boolean
    mode?: string
    /** Optional operator-set label from the deployment's `model_info`. */
    display_name?: string
    /** OpenAI request parameters this deployment accepts; `null` when LiteLLM cannot tell. */
    supported_openai_params?: string[] | null
    /**
     * Reasoning-effort levels this model accepts (e.g. `["low", "medium",
     * "high"]`). Not a native LiteLLM field — derived by scanning
     * `supports_<level>_reasoning_effort` boolean flags on this object and
     * on the sibling `litellm_params` object. See `fetchModelInfo()`.
     */
    supports_reasoning_efforts?: string[]
    input_cost_per_token?: number
    output_cost_per_token?: number
    max_input_tokens?: number
    max_output_tokens?: number
    cache_read_input_token_cost?: number
    cache_creation_input_token_cost?: number
    input_cost_per_token_above_128k_tokens?: number
    output_cost_per_token_above_128k_tokens?: number
  }
}

/** Matches LiteLLM flags like `supports_low_reasoning_effort` -> `"low"`. */
const REASONING_EFFORT_FLAG = /^supports_([a-z]+)_reasoning_effort$/

/** LiteLLM's advertisement order (`REASONING_EFFORT` in `litellm/types`). */
const EFFORT_ORDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max"]

/**
 * Reasoning-effort levels of one deployment, for LiteLLM versions whose `/public/model_hub`
 * does not report `supported_reasoning_efforts` yet. Mirrors LiteLLM's
 * `resolve_supported_reasoning_efforts` (`litellm_core_utils/reasoning_effort_capability.py`):
 *
 * - `supports_reasoning: false` → none.
 * - An explicit `reasoning_effort_levels` list wins whole.
 * - Without any `supports_<level>_reasoning_effort` flag → unknown (`undefined`), because most
 *   catalog entries carry no flag and several providers reject the opt-out defaults.
 * - Otherwise `medium`/`high` are unconditional, `minimal`/`low` opt-out (dropped only on an
 *   explicit `false`), `xhigh`/`max` opt-in. `none` is kept opt-in here: LiteLLM treats it as
 *   opt-out except for Azure's gpt-5 family, which this fallback cannot tell apart.
 */
export function extractReasoningEfforts(
  ...sources: Array<Record<string, unknown> | undefined>
): string[] | undefined {
  const merged: Record<string, unknown> = {}
  for (const source of sources) {
    if (!source || typeof source !== "object") continue
    for (const [key, value] of Object.entries(source)) {
      if (value !== null && value !== undefined && merged[key] === undefined) merged[key] = value
    }
  }
  if (merged.supports_reasoning === false) return []
  const flags = new Map<string, boolean>()
  for (const [key, value] of Object.entries(merged)) {
    const match = key.match(REASONING_EFFORT_FLAG)
    if (match && typeof value === "boolean") flags.set(match[1], value)
  }
  if (merged.supports_reasoning !== true && flags.size === 0) return undefined
  const declared = merged.reasoning_effort_levels
  if (Array.isArray(declared)) return [...new Set(declared.filter((level): level is string => typeof level === "string"))]
  if (flags.size === 0) return undefined
  const allowed = new Set<string>(["medium", "high"])
  for (const level of ["minimal", "low"]) if (flags.get(level) !== false) allowed.add(level)
  for (const [level, supported] of flags) if (supported && !["minimal", "low"].includes(level)) allowed.add(level)
  return [
    ...EFFORT_ORDER.filter((level) => allowed.has(level)),
    ...[...allowed].filter((level) => !EFFORT_ORDER.includes(level)),
  ]
}

const LIMIT_FIELDS = ["max_input_tokens", "max_output_tokens", "max_tokens"]
const LIST_FIELDS = ["supported_openai_params", "supports_reasoning_efforts"]

/**
 * Combine the `/v1/model/info` entries of the deployments LiteLLM balances one model name across. A request may
 * reach any of them, so the result is what all of them can do: a `supports_*` flag is `true` only when every
 * deployment reports `true` (`false` when some report it, unset when none do), a token limit is the smallest, and a
 * parameter or effort list keeps what every deployment that reports one lists. A cost is the highest, as LiteLLM's
 * model hub reports it, so spending is never understated. Other fields come from the first deployment.
 * LiteLLM's model hub merges the other way (any flag, largest limit), so these values take precedence in map.ts.
 */
export function mergeDeployments(infos: Array<Record<string, any>>): Record<string, any> {
  if (infos.length === 1) return infos[0]
  const merged: Record<string, any> = {}
  for (const info of infos)
    for (const [key, value] of Object.entries(info))
      if (merged[key] === undefined || merged[key] === null) merged[key] = value
  for (const key of Object.keys(merged)) {
    const values = infos.map((info) => info[key]).filter((value) => value !== undefined && value !== null)
    if (values.length === 0) continue
    if (key.startsWith("supports_") && values.every((value) => typeof value === "boolean"))
      merged[key] = values.length === infos.length && values.every(Boolean)
    else if (LIMIT_FIELDS.includes(key) && values.every((value) => typeof value === "number"))
      merged[key] = Math.min(...values)
    else if (key.endsWith("_cost") || key.includes("_cost_per_"))
      merged[key] = values.every((value) => typeof value === "number") ? Math.max(...values) : merged[key]
    else if (LIST_FIELDS.includes(key) && values.every(Array.isArray))
      merged[key] = (values[0] as unknown[]).filter((item) => values.every((list: unknown[]) => list.includes(item)))
  }
  return merged
}

/** Extra transport settings for the plugin's own requests to LiteLLM. */
export interface ClientOptions {
  headers?: Record<string, string>
  /** PEM client certificate (Bun's `fetch` `tls` option). */
  tls?: { cert: string; key: string; passphrase?: string }
}

export interface KeyInfoFields {
  key_alias?: string | null
  spend?: number
  max_budget?: number | null
  budget_duration?: string | null
  budget_reset_at?: string | null
  expires?: string | null
  [field: string]: unknown
}

/** Shape of LiteLLM's `/key/info` response; only `info` is consumed. */
export interface KeyInfoResponse {
  key?: string
  info?: KeyInfoFields
  [field: string]: unknown
}

/** Remove trailing slashes and a `/v1` suffix. */
export function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/v1\/?$/, "").replace(/\/+$/, "")
}

/**
 * Group endpoints by normalized base URL, keeping first-seen group order and
 * the endpoint order within each group.
 */
export function groupByBaseUrl<T extends { baseUrl: string }>(endpoints: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const endpoint of endpoints) {
    const key = normalizeBaseUrl(endpoint.baseUrl)
    const group = groups.get(key)
    if (group) group.push(endpoint)
    else groups.set(key, [endpoint])
  }
  return groups
}

export class LiteLLMClient {
  constructor(
    private baseUrl: string,
    private apiKey: string,
    private timeout: number = 30,
    private options: ClientOptions = {},
  ) {}

  /** Request init shared by every call. Auth headers are rejected in `headers` by the config schema. */
  private init(auth: boolean, timeoutSeconds: number): RequestInit {
    return {
      headers: { ...this.options.headers, ...(auth ? { Authorization: `Bearer ${this.apiKey}` } : {}) },
      signal: AbortSignal.timeout(timeoutSeconds * 1000),
      // Bun-specific; OpenCode runs plugins on Bun.
      ...(this.options.tls ? { tls: this.options.tls } : {}),
    } as RequestInit
  }
  
  private normalizeBaseUrl(): string {
    return normalizeBaseUrl(this.baseUrl)
  }
  
  /**
   * Fetch model hub (public endpoint, no auth required)
   */
  async fetchModelHub(): Promise<ModelHubEntry[]> {
    const url = `${this.normalizeBaseUrl()}/public/model_hub`
    
    try {
      const response = await fetch(url, this.init(false, this.timeout))
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }
      
      const data = (await response.json()) as ModelHubEntry[] | { data?: ModelHubEntry[] }
      return Array.isArray(data) ? data : (data.data || [])
    } catch (error) {
      throw new Error(
        `Failed to fetch model hub from ${url}: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }
  
  /**
   * Fetch model info (requires auth)
   */
  async fetchModelInfo(): Promise<Record<string, ModelInfoEntry["model_info"]>> {
    const url = `${this.normalizeBaseUrl()}/v1/model/info`
    
    try {
      const response = await fetch(url, this.init(true, Math.max(this.timeout, 60)))
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }
      
      const data = (await response.json()) as { data?: ModelInfoEntry[] }
      const groups = new Map<string, Array<NonNullable<ModelInfoEntry["model_info"]>>>()
      for (const item of data.data || []) {
        const key = item.key || item.model_name
        if (!key) continue
        const info: Record<string, any> = { ...(item.model_info || {}) }
        // The deployment's provider model, such as `anthropic/claude-sonnet-4-5`, to find it on models.dev.
        if (typeof item.litellm_params?.model === "string") info.upstream_model = item.litellm_params.model
        const efforts = extractReasoningEfforts(info, item.litellm_params)
        if (efforts !== undefined) {
          info.supports_reasoning_efforts = efforts
        }
        groups.set(key, [...(groups.get(key) ?? []), info])
      }
      return Object.fromEntries([...groups].map(([key, infos]) => [key, mergeDeployments(infos)]))
    } catch (error) {
      throw new Error(
        `Failed to fetch model info from ${url}: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }
  
  /**
   * Fetch key info (budget data)
   */
  async fetchKeyInfo(): Promise<KeyInfoResponse> {
    const url = `${this.normalizeBaseUrl()}/key/info`
    
    try {
      const response = await fetch(url, this.init(true, this.timeout))
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }
      
      return (await response.json()) as KeyInfoResponse
    } catch (error) {
      throw new Error(
        `Failed to fetch key info from ${url}: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }
}

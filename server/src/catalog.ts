import type { Model } from "@opencode/plugin"

/** A provider's models.dev models, as OpenCode's provider editor holds them (`editor.get(id)?.models`). */
export type CatalogLookup = (providerID: string) => ReadonlyMap<string, Model.Info> | undefined

/** What the plugin takes from a models.dev entry. LiteLLM has no source for either. */
export interface CatalogFacts {
  family?: string
  released?: number
}

// LiteLLM provider prefixes whose models.dev catalog has another name.
const CATALOG_ALIASES: Record<string, string> = {
  bedrock: "amazon-bedrock",
  bedrock_converse: "amazon-bedrock",
  fireworks_ai: "fireworks-ai",
  gemini: "google",
  vertex_ai: "google-vertex",
  vertex_ai_beta: "google-vertex",
  azure_ai: "azure",
  together_ai: "togetherai",
}

// The model makers' own catalogs, searched after the one a prefix names (as OpenCode's gateway discovery does).
const MAKERS = ["openai", "anthropic", "google", "xai", "mistral", "deepseek"]

/**
 * Look a LiteLLM model up on models.dev, the way OpenCode's built-in gateways do (core
 * `plugin/provider/gateway.ts` catalogModel): each candidate ID, with and without its `<provider>/`
 * prefix, in the catalog that prefix names, then in the model makers' catalogs. Candidates are the
 * deployment's upstream model (`litellm_params.model`, such as `anthropic/claude-sonnet-4-5`) and then
 * the model name the gateway publishes. `self`, the plugin's own provider, is never searched.
 */
export function catalogFacts(lookup: CatalogLookup, candidates: readonly (string | undefined)[], self: string): CatalogFacts {
  for (const candidate of candidates) {
    if (!candidate) continue
    const slash = candidate.indexOf("/")
    const prefix = slash > 0 ? candidate.slice(0, slash) : undefined
    const bare = slash > 0 ? candidate.slice(slash + 1) : candidate
    const own = prefix ? (CATALOG_ALIASES[prefix] ?? prefix) : undefined
    const catalogs = [...(own ? [own] : []), ...MAKERS.filter((maker) => maker !== own)].filter(
      (catalog) => catalog !== self,
    )
    for (const id of new Set([candidate, bare, bare.toLowerCase()]))
      for (const catalog of catalogs) {
        const model = lookup(catalog)?.get(id)
        if (model)
          return {
            ...(model.family ? { family: model.family } : {}),
            ...(model.time?.released ? { released: model.time.released } : {}),
          }
      }
  }
  return {}
}

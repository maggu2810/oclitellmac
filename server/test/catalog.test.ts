import { expect, test } from "bun:test"
import type { Model } from "@opencode/plugin"
import { catalogFacts } from "../src/catalog"

const model = (family: string, released = 0) => ({ family, time: { released } }) as unknown as Model.Info
const catalogs: Record<string, Map<string, Model.Info>> = {
  anthropic: new Map([["claude-sonnet-4-5", model("claude-sonnet", 1_759_000_000_000)]]),
  "amazon-bedrock": new Map([["anthropic.claude-sonnet-4-5-20250929-v1:0", model("claude-sonnet")]]),
  google: new Map([["gemini-2.5-pro", model("gemini-pro")]]),
  litellm: new Map([["gpt-5", model("wrong")]]),
}
const lookup = (id: string) => catalogs[id]

test("upstream model is found in the catalog its prefix names, then the makers'", () => {
  expect(catalogFacts(lookup, ["anthropic/claude-sonnet-4-5", "my-sonnet"], "litellm")).toEqual({
    family: "claude-sonnet",
    released: 1_759_000_000_000,
  })
  expect(catalogFacts(lookup, ["bedrock/anthropic.claude-sonnet-4-5-20250929-v1:0", "sonnet"], "litellm")).toEqual({
    family: "claude-sonnet",
  })
  // gemini/ is LiteLLM's prefix for Google AI Studio, whose models.dev catalog is `google`.
  expect(catalogFacts(lookup, ["gemini/gemini-2.5-pro"], "litellm").family).toBe("gemini-pro")
})

test("the model name is the fallback and the plugin's own provider is never searched", () => {
  expect(catalogFacts(lookup, [undefined, "claude-sonnet-4-5"], "litellm").family).toBe("claude-sonnet")
  expect(catalogFacts(lookup, ["azure/my-deployment", "gpt-5"], "litellm")).toEqual({})
  expect(catalogFacts(() => undefined, ["anthropic/claude-sonnet-4-5"], "litellm")).toEqual({})
})

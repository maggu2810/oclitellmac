import { afterEach, expect, test } from "bun:test"
import { buildModelEntry } from "../src/build"
import { categorizeModel } from "../src/categorize"
import { LiteLLMClient, extractReasoningEfforts, mergeDeployments } from "../src/fetch"
import { mapFlags, mapModalities, mapTemperature, resolveEfforts, supportedParams } from "../src/map"

test("effort fallback follows LiteLLM's flag polarity", () => {
  // Only xhigh flagged: medium/high are unconditional, minimal/low opt-out.
  expect(extractReasoningEfforts({ supports_reasoning: true, supports_xhigh_reasoning_effort: true })).toEqual([
    "minimal",
    "low",
    "medium",
    "high",
    "xhigh",
  ])
  // An explicit false drops an opt-out level; max stays opt-in.
  expect(
    extractReasoningEfforts({
      supports_minimal_reasoning_effort: false,
      supports_low_reasoning_effort: true,
      supports_max_reasoning_effort: false,
    }),
  ).toEqual(["low", "medium", "high"])
})

test("effort fallback: declared lists win, no flags is unknown, reasoning off is none", () => {
  expect(extractReasoningEfforts({ supports_reasoning: true, reasoning_effort_levels: ["none", "high", "max"] })).toEqual([
    "none",
    "high",
    "max",
  ])
  expect(extractReasoningEfforts({ supports_reasoning: true })).toBeUndefined()
  expect(extractReasoningEfforts({})).toBeUndefined()
  expect(extractReasoningEfforts({ supports_reasoning: false, supports_high_reasoning_effort: true })).toEqual([])
})

test("effort fallback reads flags from litellm_params too", () => {
  expect(extractReasoningEfforts({ supports_reasoning: true }, { supports_none_reasoning_effort: true })).toEqual([
    "none",
    "minimal",
    "low",
    "medium",
    "high",
  ])
})

test("model hub's resolved efforts win, including an empty list", () => {
  const info = { supports_reasoning_efforts: ["low", "medium", "high"] }
  expect(resolveEfforts({ supported_reasoning_efforts: ["high"] }, info)).toEqual(["high"])
  expect(resolveEfforts({ supported_reasoning_efforts: [] }, info)).toEqual([])
  expect(resolveEfforts({ supported_reasoning_efforts: null }, info)).toEqual(["low", "medium", "high"])
  expect(buildModelEntry({ model_group: "m", supported_reasoning_efforts: [] }, info, "chat").variants).toBeUndefined()
})

test("temperature comes from supported_openai_params and stays unknown without them", () => {
  expect(mapTemperature({ supported_openai_params: ["temperature", "tools"] }, {})).toBe(true)
  expect(mapTemperature({ supported_openai_params: ["tools"] }, {})).toBe(false)
  // LiteLLM defaults the hub list to []: fall back to the deployment's list.
  expect(mapTemperature({ supported_openai_params: [] }, { supported_openai_params: ["temperature"] })).toBe(true)
  expect(mapTemperature({ supported_openai_params: [] }, { supported_openai_params: null })).toBeUndefined()
})

test("entries carry routing hints and the operator's display name", () => {
  const entry = buildModelEntry(
    { model_group: "o-pro", mode: "responses", supported_openai_params: ["cache_control"] },
    { display_name: "  O Pro  " },
    "chat",
  )
  expect(entry.name).toBe("O Pro")
  expect(entry.responses).toBe(true)
  expect(entry.cache_control).toBe(true)
  expect(entry.temperature).toBe(false)
  expect(buildModelEntry({ model_group: "plain" }, { display_name: " " }, "chat").name).toBe("plain")
})

test("responses mode is a chat category", () => {
  expect(categorizeModel("gpt-image-pro", "responses")).toBe("chat")
})

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

test("the client sends custom headers and the client certificate", async () => {
  const calls: Array<{ url: string; init: any }> = []
  globalThis.fetch = (async (url: string, init: any) => {
    calls.push({ url, init })
    return new Response(JSON.stringify({ data: [] }))
  }) as unknown as typeof fetch
  const tls = { cert: "CERT", key: "KEY" }
  const client = new LiteLLMClient("https://gw.example/v1", "sk", 30, {
    headers: { "CF-Access-Client-Id": "id" },
    tls,
  })
  await client.fetchModelHub()
  await client.fetchModelInfo()
  expect(calls[0].url).toBe("https://gw.example/public/model_hub")
  expect(calls[0].init.headers).toEqual({ "CF-Access-Client-Id": "id" })
  expect(calls[0].init.tls).toEqual(tls)
  expect(calls[1].init.headers).toEqual({ "CF-Access-Client-Id": "id", Authorization: "Bearer sk" })
})

test("deployments of one model name merge to what all of them support", () => {
  const merged = mergeDeployments([
    {
      supports_function_calling: true,
      supports_vision: true,
      supports_pdf_input: true,
      supports_reasoning: null,
      max_input_tokens: 1_000_000,
      max_output_tokens: 64_000,
      input_cost_per_token: 3e-6,
      supported_openai_params: ["temperature", "tools", "cache_control"],
      supports_reasoning_efforts: ["low", "medium", "high"],
      display_name: "Sonnet",
    },
    {
      supports_function_calling: true,
      supports_vision: false,
      max_input_tokens: 200_000,
      max_output_tokens: 64_000,
      input_cost_per_token: 6e-6,
      supported_openai_params: ["temperature", "tools"],
      supports_reasoning_efforts: ["medium", "high"],
    },
  ])
  expect(merged).toEqual({
    supports_function_calling: true,
    supports_vision: false,
    // Reported by one deployment only: the other may not take PDFs.
    supports_pdf_input: false,
    supports_reasoning: null,
    max_input_tokens: 200_000,
    max_output_tokens: 64_000,
    input_cost_per_token: 6e-6,
    supported_openai_params: ["temperature", "tools"],
    supports_reasoning_efforts: ["medium", "high"],
    display_name: "Sonnet",
  })
  const single = { supports_vision: true }
  expect(mergeDeployments([single])).toBe(single)
})

test("model info flags win over the model hub's any-deployment flags", () => {
  const hub = { supports_vision: true, supports_function_calling: true, supports_reasoning: true }
  const info = { supports_vision: false, supports_function_calling: false }
  expect(mapFlags(hub, info)).toEqual({ tool_call: false, attachment: false, reasoning: true })
  expect(mapModalities(hub, info).input).toEqual(["text"])
  expect(supportedParams({ supported_openai_params: ["temperature"] }, { supported_openai_params: ["tools"] })).toEqual([
    "tools",
  ])
  expect(supportedParams({ supported_openai_params: ["temperature"] }, { supported_openai_params: null })).toEqual([
    "temperature",
  ])
})

test("Claude behind an alias gets cache breakpoints from its upstream model", () => {
  const entry = (info: Record<string, unknown>) => buildModelEntry({ model_group: "team-default" }, info, "chat")
  expect(entry({ upstream_model: "bedrock/us.anthropic.claude-sonnet-4-5-20250929-v1:0" }).cache_control).toBe(true)
  expect(entry({ upstream_model: "openai/gpt-5" }).cache_control).toBeUndefined()
})

test("tiered cache prices of deployments merge to the highest", () => {
  const merged = mergeDeployments([
    { cache_read_input_token_cost_above_200k_tokens: 1e-6 },
    { cache_read_input_token_cost_above_200k_tokens: 2e-6 },
  ])
  expect(merged.cache_read_input_token_cost_above_200k_tokens).toBe(2e-6)
})

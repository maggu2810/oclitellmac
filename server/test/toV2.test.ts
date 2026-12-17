import { expect, test } from "bun:test"
import { buildModelEntry } from "../src/build"
import { ANTHROPIC_PACKAGE, IMAGES_PACKAGE, MEDIA_TYPES, RESPONSES_PACKAGE, toModelInfo } from "../src/toV2"

const hub = { model_group: "claude-sonnet-5", supports_function_calling: true }
const info = {
  input_cost_per_token: 0.000002,
  output_cost_per_token: 0.00001,
  cache_read_input_token_cost: 0.0000002,
  cache_creation_input_token_cost: 0.0000025,
  max_input_tokens: 200000,
  max_output_tokens: 64000,
  supports_reasoning: true,
  supports_adaptive_thinking: true,
  supports_reasoning_efforts: ["max", "xhigh"],
}
const entry = buildModelEntry(hub, info, "chat")

test("OpenAI-compatible route leaves compatibility to the provider", () => {
  const model = toModelInfo("p", entry, { enabled: true, anthropic: false, providerSetsCacheKey: true })
  expect(model.package).toBeUndefined()
  expect(model.compatibility).toBeUndefined()
  expect(model.variants.map((variant) => variant.id)).toEqual(Object.keys(entry.variants))
  expect(model.variants[0].settings).toEqual({ reasoningEffort: model.variants[0].id })
})

test("Anthropic route uses the bundled Anthropic package", () => {
  expect(ANTHROPIC_PACKAGE).toBe("@opencode/ai/providers/anthropic")
})

test("Anthropic route turns off a provider-level prompt cache key", () => {
  const model = toModelInfo("p", entry, { enabled: true, anthropic: true, providerSetsCacheKey: true })
  expect(model.package).toBe(ANTHROPIC_PACKAGE)
  expect(model.compatibility).toEqual({ supportsPromptCacheKey: false })
})

test("Anthropic route sets no compatibility when the provider has none", () => {
  expect(toModelInfo("p", entry, { enabled: true, anthropic: true }).compatibility).toBeUndefined()
})

test("Anthropic adaptive variants carry thinking and effort", () => {
  const model = toModelInfo("p", entry, { enabled: true, anthropic: true })
  expect(model.variants.map((variant) => variant.id)).toEqual(["low", "medium", "high", "xhigh", "max"])
  expect(model.variants[2].settings).toEqual({
    thinking: { type: "adaptive", display: "summarized" },
    effort: "high",
  })
})

test("Anthropic budget variants follow the output limit", () => {
  const budget = buildModelEntry({ model_group: "claude-haiku-4.5" }, { supports_reasoning: true, max_output_tokens: 64000, max_input_tokens: 200000 }, "chat")
  const model = toModelInfo("p", budget, { enabled: true, anthropic: true })
  expect(model.variants).toEqual([
    { id: "high", settings: { thinking: { type: "enabled", budgetTokens: 16000 } } },
    { id: "max", settings: { thinking: { type: "enabled", budgetTokens: 31999 } } },
  ])
})

test("models without reasoning have no Anthropic variants", () => {
  const plain = buildModelEntry({ model_group: "claude-x" }, {}, "chat")
  expect(toModelInfo("p", plain, { enabled: true, anthropic: true }).variants).toEqual([])
})

test("entries cached before thinking support still convert", () => {
  const { thinking: _, ...legacy } = entry
  expect(toModelInfo("p", legacy, { enabled: true, anthropic: true }).variants).toEqual([])
})

test("costs, limits and enabled state are the same on both routes", () => {
  const generic = toModelInfo("p", entry, { enabled: false, anthropic: false })
  const native = toModelInfo("p", entry, { enabled: false, anthropic: true })
  expect(native.cost).toEqual(generic.cost)
  expect(native.limit).toEqual(generic.limit)
  expect(native.enabled).toBe(false)
  expect(generic.cost[0].input).toBeCloseTo(2)
  expect(generic.cost[0].output).toBeCloseTo(10)
  expect(generic.cost[0].cache.read).toBeCloseTo(0.2)
  expect(generic.cost[0].cache.write).toBeCloseTo(2.5)
})

test("cache breakpoints mark an OpenAI-compatible model with the Anthropic cache format", () => {
  const model = toModelInfo("p", entry, { enabled: true, anthropic: false, cacheBreakpoints: true })
  expect(model.package).toBeUndefined()
  expect(model.compatibility).toEqual({ cacheFormat: "anthropic" })
})

test("cache breakpoints do not change Anthropic-route models", () => {
  const model = toModelInfo("p", entry, { enabled: true, anthropic: true, cacheBreakpoints: true })
  expect(model.package).toBe(ANTHROPIC_PACKAGE)
  expect(model.compatibility).toBeUndefined()
})

test("models without cache breakpoints get no cache format", () => {
  expect(toModelInfo("p", entry, { enabled: true, anthropic: false }).compatibility).toBeUndefined()
})

const imageEntry = buildModelEntry(
  { model_group: "gpt-image-2", supports_vision: true },
  { supports_reasoning_efforts: ["low", "high"] },
  "image_generation",
)

test("image models use the bundled images package and produce images", () => {
  const model = toModelInfo("p", imageEntry, { enabled: true, image: true, anthropic: false, cacheBreakpoints: true })
  expect(model.type).toBe("image")
  expect(model.package).toBe(IMAGES_PACKAGE)
  expect(IMAGES_PACKAGE).toBe("@opencode/ai/providers/openai-compatible/images")
  expect(model.compatibility).toBeUndefined()
  expect(model.variants).toEqual([])
  expect(model.capabilities.output).toEqual(["image"])
  expect(model.capabilities.input).toEqual(imageEntry.modalities.input)
})

test("image models matching anthropicModels still use the images package", () => {
  const claudeImage = buildModelEntry({ model_group: "claude-image" }, {}, "image_generation")
  const model = toModelInfo("p", claudeImage, { enabled: false, image: true, anthropic: true, providerSetsCacheKey: true })
  expect(model.type).toBe("image")
  expect(model.package).toBe(IMAGES_PACKAGE)
  expect(model.compatibility).toBeUndefined()
  expect(model.variants).toEqual([])
  expect(model.enabled).toBe(false)
})

test("chat models have no type", () => {
  expect(toModelInfo("p", entry, { enabled: true, anthropic: true }).type).toBeUndefined()
})

test("responses-mode models use the Open Responses package with plain effort variants", () => {
  const responses = buildModelEntry(
    { model_group: "o-pro", mode: "responses", supported_reasoning_efforts: ["high"], supported_openai_params: ["cache_control"] },
    {},
    "chat",
  )
  const model = toModelInfo("p", responses, { enabled: true, anthropic: false, cacheBreakpoints: true })
  expect(model.package).toBe(RESPONSES_PACKAGE)
  expect(model.compatibility).toBeUndefined()
  expect(model.variants).toEqual([{ id: "high", settings: { reasoningEffort: "high" } }] as any)
})

test("the Anthropic route wins over the Responses route", () => {
  const responses = buildModelEntry({ model_group: "claude-x", mode: "responses" }, {}, "chat")
  expect(toModelInfo("p", responses, { enabled: true, anthropic: true }).package).toBe(ANTHROPIC_PACKAGE)
})

test("LiteLLM's cache_control support turns on breakpoints on the chat route", () => {
  const cached = buildModelEntry({ model_group: "sonnet-alias", supported_openai_params: ["cache_control"] }, {}, "chat")
  expect(toModelInfo("p", cached, { enabled: true, anthropic: false }).compatibility).toEqual({ cacheFormat: "anthropic" })
})

test("temperature is declared from LiteLLM and capability overrides apply last", () => {
  const known = buildModelEntry({ model_group: "o3", supported_openai_params: ["tools"] }, {}, "chat")
  expect(toModelInfo("p", known, { enabled: true, anthropic: false }).capabilities.temperature).toBe(false)
  const unknown = buildModelEntry({ model_group: "x" }, {}, "chat")
  expect("temperature" in toModelInfo("p", unknown, { enabled: true, anthropic: false }).capabilities).toBe(false)
  const overridden = toModelInfo("p", known, {
    enabled: true,
    anthropic: false,
    capabilities: { temperature: true, input: ["text", "image"] },
  })
  expect(overridden.capabilities.temperature).toBe(true)
  expect(overridden.capabilities.input).toEqual(["text", "image"])
})

test("speech, transcription and embedding models get their own type and package", () => {
  const tts = buildModelEntry({ model_group: "tts-1", mode: "audio_speech" }, {}, "audio_speech")
  const speech = toModelInfo("p", tts, { enabled: true, media: "speech", anthropic: true, cacheBreakpoints: true })
  expect(speech.type).toBe("speech")
  expect(speech.package).toBe(MEDIA_TYPES.speech.package)
  expect(speech.capabilities).toEqual({ tools: false, input: ["text"], output: ["audio"] })
  expect(speech.variants).toEqual([])
  expect(speech.compatibility).toBeUndefined()

  const stt = buildModelEntry({ model_group: "whisper-1" }, {}, "transcription")
  const transcription = toModelInfo("p", stt, { enabled: true, media: "transcription", anthropic: false })
  expect(transcription.type).toBe("transcription")
  expect(transcription.package).toBe("@opencode/ai/providers/openai-compatible/transcriptions")
  expect(transcription.capabilities.input).toEqual(["audio"])

  const embed = buildModelEntry({ model_group: "text-embedding-3-large" }, {}, "embedding")
  expect(toModelInfo("p", embed, { enabled: false, media: "embedding", anthropic: false }).type).toBe("embedding")
})

test("every context price tier LiteLLM reports becomes a cost tier at its own size", () => {
  const entry = buildModelEntry(
    { model_group: "gpt-5.4", input_cost_per_token_above_200k_tokens: 9e-6 },
    {
      input_cost_per_token: 2.5e-6,
      output_cost_per_token: 15e-6,
      cache_read_input_token_cost: 0.25e-6,
      input_cost_per_token_above_272k_tokens: 5e-6,
      output_cost_per_token_above_272k_tokens: 22.5e-6,
      cache_read_input_token_cost_above_272k_tokens: 0.5e-6,
      input_cost_per_token_above_272k_tokens_priority: 99e-6,
      input_cost_per_token_above_128k_tokens: 4e-6,
    },
    "chat",
  )
  const model = toModelInfo("p", entry, { enabled: true, anthropic: false })
  expect(model.cost).toEqual([
    // No cache-write price: priced as input.
    { input: 2.5, output: 15, cache: { read: 0.25, write: 2.5 } },
    { tier: { type: "context", size: 128_000 }, input: 4, output: 15, cache: { read: 0.25, write: 4 } },
    { tier: { type: "context", size: 200_000 }, input: 9, output: 15, cache: { read: 0.25, write: 9 } },
    { tier: { type: "context", size: 272_000 }, input: 5, output: 22.5, cache: { read: 0.5, write: 5 } },
  ])
})

test("model lists cached by older versions keep their 200k tier", () => {
  const cached = { id: "m", cost: { input: 3, output: 15, cache_read: 0.3, context_over_200k: { input: 6, output: 22.5 } } }
  expect(toModelInfo("p", cached, { enabled: true, anthropic: false }).cost).toEqual([
    { input: 3, output: 15, cache: { read: 0.3, write: 3 } },
    { tier: { type: "context", size: 200_000 }, input: 6, output: 22.5, cache: { read: 0.3, write: 6 } },
  ])
})

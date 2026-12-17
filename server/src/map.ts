/**
 * Field mapping helpers for LiteLLM to OpenCode ModelConfig translation.
 */

type AnyRecord = Record<string, any>;

/**
 * LiteLLM reports `input_cost_per_token` / `output_cost_per_token` (and the
 * cache / extended-context variants) in USD per single token. OpenCode's
 * `cost.input` / `cost.output` ModelConfig fields are USD per **million**
 * tokens — `packages/opencode/src/session/session.ts` divides token counts
 * by this same constant before multiplying by the cost fields. Without this
 * conversion, every displayed/tracked cost would be 1,000,000x too low.
 *
 * See docs/litellm-integration/field-coverage-comparison.md §2a
 * ("Cost unit conversion") for the full rationale.
 */
const USD_PER_TOKEN_TO_PER_MILLION = 1_000_000;

/**
 * Return the first non-null/undefined value from (dict, key) pairs.
 */
function getFirst(...sources: Array<[AnyRecord, string]>): any {
	for (const [d, k] of sources) {
		const v = d[k];
		if (v !== null && v !== undefined) {
			return v;
		}
	}
	return null;
}

/**
 * Map LiteLLM capability flags to flat OpenCode ModelConfig boolean fields.
 *
 * OpenCode ModelConfig fields (packages/core/src/v1/config/provider.ts —
 * see docs/litellm-integration/source-map.md for the exact commit):
 *     tool_call   — supports_function_calling / supports_parallel_function_calling
 *     attachment  — supports_vision (image input)
 *     reasoning   — supports_reasoning
 *
 * `temperature` is not a flag here; see mapTemperature().
 *
 * 'interleaved' is intentionally omitted: there is no reliable LiteLLM
 * source for which provider-specific field name reasoning text should be
 * routed to (see docs/litellm-integration/field-coverage-comparison.md §2a).
 */
/**
 * A capability from `/v1/model/info`, merged so it holds for every deployment of the model
 * (fetch.ts mergeDeployments), or from the model hub when model info does not report it. The hub
 * sets a flag when any deployment has it, so it is only the fallback.
 */
function reported(info: unknown, hub: unknown): boolean {
	return typeof info === "boolean" ? info : Boolean(hub);
}

export function mapFlags(
	hub: AnyRecord,
	info: AnyRecord,
): Record<string, boolean> {
	const toolCall = reported(
		info.supports_function_calling,
		hub.supports_function_calling || hub.supports_parallel_function_calling,
	);
	const attachment = reported(info.supports_vision, hub.supports_vision);
	const reasoning = reported(info.supports_reasoning, hub.supports_reasoning);
	return {
		tool_call: toolCall,
		attachment: attachment,
		reasoning: reasoning,
	};
}

/**
 * The OpenAI request parameters LiteLLM accepts for this model, or `undefined` when unknown.
 *
 * The `/v1/model/info` value holds for every deployment of the model (fetch.ts mergeDeployments)
 * and is `null` when LiteLLM cannot resolve the provider. The model-hub list is the last
 * deployment's, and LiteLLM defaults it to `[]`, so an empty list means "unknown" either way.
 */
export function supportedParams(hub: AnyRecord, info: AnyRecord): string[] | undefined {
	for (const value of [info.supported_openai_params, hub.supported_openai_params]) {
		if (Array.isArray(value) && value.length > 0) return value;
	}
	return undefined;
}

/**
 * Whether the model accepts a sampling temperature: `true`/`false` when LiteLLM lists its
 * supported parameters, `undefined` when unknown. OpenCode drops a configured temperature only
 * for `false` and otherwise sends what the agent sets, so an explicit `false` keeps requests to
 * models such as OpenAI's o-series from being rejected.
 */
export function mapTemperature(hub: AnyRecord, info: AnyRecord): boolean | undefined {
	const params = supportedParams(hub, info);
	return params === undefined ? undefined : params.includes("temperature");
}

/**
 * Whether LiteLLM forwards Anthropic-style `cache_control` markers for this model on
 * Chat Completions. LiteLLM lists `cache_control` only for providers that take it
 * (Anthropic, Azure AI). Bedrock and Vertex Claude also take markers without listing them
 * (`llms/bedrock/chat/converse_transformation.py`, `llms/vertex_ai/vertex_ai_partner_models/anthropic/`),
 * so a deployment whose upstream model names Claude counts too, as in OpenCode's built-in
 * LiteLLM provider. This reaches Claude models behind aliases that `anthropicModels` misses.
 */
export function mapCacheControl(hub: AnyRecord, info: AnyRecord): boolean {
	if (typeof info.upstream_model === "string" && info.upstream_model.toLowerCase().includes("claude")) return true;
	return supportedParams(hub, info)?.includes("cache_control") === true;
}

/** LiteLLM's mode for models it serves through the OpenAI Responses API. */
export function mapResponses(hub: AnyRecord, info: AnyRecord): boolean {
	return (hub.mode ?? info.mode) === "responses";
}

/** An operator-set `model_info.display_name`, if it is a usable label. */
export function mapDisplayName(info: AnyRecord): string | undefined {
	const name = typeof info.display_name === "string" ? info.display_name.trim() : "";
	return name.length > 0 ? name : undefined;
}

/**
 * Build modalities.{input,output} arrays from LiteLLM capability flags.
 *
 * Input modalities:
 *     text   — always present for chat models
 *     image  — supports_vision  (hub or info)
 *     audio  — supports_audio_input  (info only)
 *     pdf    — supports_pdf_input    (info only)
 *     video  — no LiteLLM source; omitted
 *
 * Output modalities:
 *     text   — always present
 *     audio  — supports_audio_output (info only)
 *     image/video/pdf — no LiteLLM source; omitted
 */
export function mapModalities(
	hub: AnyRecord,
	info: AnyRecord,
): { input: string[]; output: string[] } {
	const inputs: string[] = ["text"];
	const outputs: string[] = ["text"];

	if (reported(info.supports_vision, hub.supports_vision)) {
		inputs.push("image");
	}
	if (info.supports_audio_input) {
		inputs.push("audio");
	}
	if (info.supports_pdf_input) {
		inputs.push("pdf");
	}

	if (info.supports_audio_output) {
		outputs.push("audio");
	}

	return { input: inputs, output: outputs };
}

/**
 * Map LiteLLM cost fields to OpenCode ModelConfig cost struct.
 *
 * OpenCode requires both cost.input and cost.output; if either is missing
 * from both sources, the whole cost block is omitted.
 *
 * Schema (packages/core/src/v1/config/provider.ts — see
 * docs/litellm-integration/source-map.md for the exact commit):
 *     cost.input          number   required
 *     cost.output         number   required
 *     cost.cache_read     number?  optional
 *     cost.cache_write    number?  optional
 *     cost.tiers[]        { size, input, output, cache_read?, cache_write? }
 *                         prices above `size` context tokens (see mapCostTiers)
 *
 * All values are converted from LiteLLM's USD-per-single-token convention
 * to OpenCode's USD-per-million-token convention — see
 * USD_PER_TOKEN_TO_PER_MILLION above and
 * docs/litellm-integration/field-coverage-comparison.md §2a.
 */
export function mapCost(hub: AnyRecord, info: AnyRecord): AnyRecord | null {
	const inputCost = getFirst(
		[info, "input_cost_per_token"],
		[hub, "input_cost_per_token"],
	);
	const outputCost = getFirst(
		[info, "output_cost_per_token"],
		[hub, "output_cost_per_token"],
	);

	if (inputCost === null || outputCost === null) {
		return null;
	}

	const cost: AnyRecord = {
		input: inputCost * USD_PER_TOKEN_TO_PER_MILLION,
		output: outputCost * USD_PER_TOKEN_TO_PER_MILLION,
	};

	// Optional cache costs — only available from /v1/model/info.
	const cacheRead = getFirst(
		[info, "cache_read_input_token_cost"],
		[hub, "cache_read_input_token_cost"],
	);
	const cacheWrite = getFirst(
		[info, "cache_creation_input_token_cost"],
		[hub, "cache_creation_input_token_cost"],
	);
	if (cacheRead !== null) {
		cost.cache_read = cacheRead * USD_PER_TOKEN_TO_PER_MILLION;
	}
	if (cacheWrite !== null) {
		cost.cache_write = cacheWrite * USD_PER_TOKEN_TO_PER_MILLION;
	}

	// Prices above a context size, one tier per threshold LiteLLM reports (`*_above_<N>k_tokens`).
	const tiers = mapCostTiers(hub, info, cost);
	if (tiers.length > 0) {
		cost.tiers = tiers;
	}

	return cost;
}

const TIER_KEY =
	/^(input_cost_per_token|output_cost_per_token|cache_read_input_token_cost|cache_creation_input_token_cost)_above_(\d+)k_tokens$/;

/**
 * Context-size price tiers: LiteLLM prices requests above a threshold separately
 * (`input_cost_per_token_above_272k_tokens`, `..._above_200k_tokens`, ...), with
 * `<N>k` meaning N * 1000 tokens (`litellm/cost/shared/rate_keys.py`). Thresholds
 * of 100k, 128k, 200k and 272k occur; service-tier variants (`_priority`, `_flex`,
 * `_batches`) do not apply to normal requests and are skipped.
 *
 * Per threshold, a price LiteLLM does not raise keeps the next lower one: the
 * base input/output price, and for cached tokens the base cache price, else the
 * tier's input price. `/v1/model/info` wins over the model hub per field.
 */
export function mapCostTiers(
	hub: AnyRecord,
	info: AnyRecord,
	base: AnyRecord,
): Array<{ size: number; input: number; output: number; cache_read: number; cache_write: number }> {
	const found = new Map<number, Record<string, number>>();
	for (const source of [hub, info]) {
		for (const [key, value] of Object.entries(source ?? {})) {
			const match = key.match(TIER_KEY);
			if (!match || typeof value !== "number") continue;
			const size = Number(match[2]) * 1000;
			const tier = found.get(size) ?? {};
			tier[match[1]] = value * USD_PER_TOKEN_TO_PER_MILLION;
			found.set(size, tier);
		}
	}
	return [...found]
		.sort(([a], [b]) => a - b)
		.filter(([, tier]) => tier.input_cost_per_token !== undefined || tier.output_cost_per_token !== undefined)
		.map(([size, tier]) => {
			const input = tier.input_cost_per_token ?? base.input;
			return {
				size,
				input,
				output: tier.output_cost_per_token ?? base.output,
				cache_read: tier.cache_read_input_token_cost ?? base.cache_read ?? input,
				cache_write: tier.cache_creation_input_token_cost ?? base.cache_write ?? input,
			};
		});
}

/**
 * Reasoning-effort levels for the model group. Prefers LiteLLM's own resolution
 * (`supported_reasoning_efforts` on `/public/model_hub`), which also intersects
 * the levels of every deployment in the group; falls back to the per-deployment
 * flags `fetch.ts` resolves into `supports_reasoning_efforts`.
 */
export function resolveEfforts(hub: AnyRecord, info: AnyRecord): string[] | undefined {
	if (Array.isArray(hub.supported_reasoning_efforts)) return hub.supported_reasoning_efforts;
	return Array.isArray(info.supports_reasoning_efforts) ? info.supports_reasoning_efforts : undefined;
}

/**
 * Build the OpenCode `variants` map from the resolved reasoning-effort levels
 * (see resolveEfforts()).
 *
 * Returns `undefined` (rather than an empty object) when no levels are
 * reported, so callers can omit the `variants` key entirely.
 */
export function mapVariants(
	hub: AnyRecord,
	info: AnyRecord,
): Record<string, { reasoningEffort: string }> | undefined {
	const efforts = resolveEfforts(hub, info);
	if (!efforts || efforts.length === 0) {
		return undefined;
	}
	return Object.fromEntries(
		efforts.map((effort) => [effort, { reasoningEffort: effort }]),
	);
}

/**
 * Map LiteLLM token limits to OpenCode ModelConfig limit struct.
 *
 * OpenCode requires both limit.context and limit.output; if either is
 * absent from both sources, the whole limit block is omitted.
 *
 * Schema (packages/core/src/v1/config/provider.ts — see
 * docs/litellm-integration/source-map.md for the exact commit):
 *     limit.context   number   required
 *     limit.input     number?  optional (set to same value as context)
 *     limit.output    number   required
 */
export function mapLimit(hub: AnyRecord, info: AnyRecord): AnyRecord | null {
	const maxContext = getFirst([info, "max_input_tokens"], [hub, "max_input_tokens"]);
	const maxOutput = getFirst(
		[info, "max_output_tokens"],
		[info, "max_tokens"],
		[hub, "max_output_tokens"],
		[hub, "max_tokens"],
	);

	if (maxContext === null || maxOutput === null) {
		return null;
	}

	return {
		context: Number(maxContext),
		input: Number(maxContext),
		output: Number(maxOutput),
	};
}

const ANTHROPIC_EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"];

export type Thinking = { mode: "adaptive"; efforts: string[] } | { mode: "budget" };

/**
 * Describe how a Claude model takes reasoning settings on the Anthropic route.
 *
 * LiteLLM only flags the levels beyond the base ones (`supports_xhigh_…`,
 * `supports_max_…`), so low/medium/high are implied by adaptive thinking.
 * Models with reasoning but no adaptive flag use a token budget.
 */
export function mapThinking(hub: AnyRecord, info: AnyRecord): Thinking | undefined {
	if (info.supports_adaptive_thinking === true) {
		const reported = new Set<string>(resolveEfforts(hub, info) ?? []);
		return {
			mode: "adaptive",
			efforts: ANTHROPIC_EFFORT_LEVELS.filter(
				(level, index) => index < 3 || reported.has(level),
			),
		};
	}
	if (reported(info.supports_reasoning, hub.supports_reasoning)) {
		return { mode: "budget" };
	}
	return undefined;
}

/**
 * Model entry builder for OpenCode ModelConfig.
 */

import type { Category } from "./categorize";
import {
	mapCacheControl,
	mapCost,
	mapDisplayName,
	mapFlags,
	mapLimit,
	mapModalities,
	mapResponses,
	mapTemperature,
	mapThinking,
	mapVariants,
} from "./map";

type AnyRecord = Record<string, any>;

/**
 * Build the full ModelConfig dict for one model.
 *
 * Only fields with actual data are included; empty / False values are
 * omitted so the config stays minimal and readable.
 */
export function buildModelEntry(
	hub: AnyRecord,
	info: AnyRecord,
	category: Category,
): AnyRecord {
	const modelId: string = hub.model_group;
	const model: AnyRecord = {
		id: modelId,
		name: mapDisplayName(info) ?? modelId,
	};
	// Not an OpenCode field: index.ts uses it to look the model up on models.dev.
	if (typeof info.upstream_model === "string") {
		model.upstream = info.upstream_model;
	}

	// All models discovered from a live LiteLLM proxy are known-good/active;
	// valid since opencode widened ModelConfig.status to include "active"
	// (see docs/litellm-integration/field-coverage-comparison.md §2a).
	if (category === "chat") {
		model.status = "active";
	}

	// Flat capability flags (all optional; omit when False to keep config clean).
	const flags = mapFlags(hub, info);
	for (const [key, value] of Object.entries(flags)) {
		if (value) {
			model[key] = value;
		}
	}

	// Sampling temperature: true/false when LiteLLM lists its parameters, unset when unknown.
	const temperature = mapTemperature(hub, info);
	if (temperature !== undefined) {
		model.temperature = temperature;
	}

	// Routing hints, read by toV2.ts.
	if (mapCacheControl(hub, info)) {
		model.cache_control = true;
	}
	if (mapResponses(hub, info)) {
		model.responses = true;
	}

	// Modalities (always populated — at minimum ["text"] for both).
	model.modalities = mapModalities(hub, info);

	// Cost block (omit entirely if input or output cost is unknown).
	const cost = mapCost(hub, info);
	if (cost !== null) {
		model.cost = cost;
	}

	// Limit block (omit entirely if context or output limit is unknown).
	const limit = mapLimit(hub, info);
	if (limit !== null) {
		model.limit = limit;
	}

	// Reasoning-effort variants (omit entirely if LiteLLM reports none).
	const variants = mapVariants(hub, info);
	if (variants !== undefined) {
		model.variants = variants;
	}

	// Raw thinking capabilities, used by the Anthropic route (see toV2.ts).
	const thinking = mapThinking(hub, info);
	if (thinking !== undefined) {
		model.thinking = thinking;
	}

	return model;
}

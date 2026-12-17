import { readFile } from "fs/promises"
import { homedir } from "os"
import path from "path"
import { matchesAny } from "./match"
import type { CapabilityOverride } from "./toV2"

/** Endpoint fields that may hold `{env:VAR}` and `{file:path}` references. */
export interface ReferenceFields {
  baseUrl: string
  apiKey: string
  providerOptions?: {
    headers?: Record<string, string>
    tls?: { cert: string; key: string; passphrase?: string }
  }
}

const REFERENCE = /\{(env|file):([^}]+)\}/g

async function resolveString(text: string, configDir: string, env: Record<string, string | undefined>) {
  const values = await Promise.all(
    Array.from(text.matchAll(REFERENCE), async ([token, kind, name]) => {
      if (kind === "env") {
        const value = env[name]
        if (!value) throw new Error(`${token}: environment variable is not set`)
        return value
      }
      const expanded = name.startsWith("~/") ? path.join(homedir(), name.slice(2)) : name
      const file = path.resolve(configDir, expanded)
      const content = await readFile(file, "utf-8").catch((error: Error) => {
        throw new Error(`${token}: cannot read ${file}: ${error.message}`)
      })
      return content.trim()
    }),
  )
  let index = 0
  return text.replace(REFERENCE, () => values[index++])
}

/**
 * Replace `{env:VAR}` and `{file:path}` references, with OpenCode's rules: a relative path is relative to the
 * config file's directory, `~/` is the home directory and the file content is trimmed. Unlike OpenCode, which
 * substitutes an empty string, an unset variable or unreadable file is an error, so the endpoint is skipped
 * instead of sending an empty key. Only the fields of ReferenceFields are resolved.
 */
export async function resolveReferences<T extends ReferenceFields>(
  endpoint: T,
  configDir: string,
  env: Record<string, string | undefined> = process.env,
): Promise<T> {
  const resolve = (text: string) => resolveString(text, configDir, env)
  const { headers, tls } = endpoint.providerOptions ?? {}
  const [baseUrl, apiKey] = await Promise.all([resolve(endpoint.baseUrl), resolve(endpoint.apiKey)])
  const resolvedHeaders = headers
    ? Object.fromEntries(await Promise.all(Object.entries(headers).map(async ([name, value]) => [name, await resolve(value)])))
    : undefined
  const resolvedTls = tls
    ? {
        cert: await resolve(tls.cert),
        key: await resolve(tls.key),
        ...(tls.passphrase !== undefined ? { passphrase: await resolve(tls.passphrase) } : {}),
      }
    : undefined
  if (resolvedTls && (!resolvedTls.cert || !resolvedTls.key)) throw new Error("TLS certificate or key is empty")
  return {
    ...endpoint,
    baseUrl,
    apiKey,
    ...(endpoint.providerOptions
      ? {
          providerOptions: {
            ...endpoint.providerOptions,
            ...(resolvedHeaders ? { headers: resolvedHeaders } : {}),
            ...(resolvedTls ? { tls: resolvedTls } : {}),
          },
        }
      : {}),
  }
}

/** Models kept by `includeModels` (unset keeps all) and not dropped by `excludeModels`. */
export function selectModels<T extends { id: string }>(
  models: T[],
  include: readonly string[] | undefined,
  exclude: readonly string[],
): T[] {
  return models.filter(
    (model) => (include === undefined || matchesAny(model.id, include)) && !matchesAny(model.id, exclude),
  )
}

/** Merge every `modelCapabilities` entry whose pattern matches, in config order. */
export function mergeCapabilities(
  id: string,
  overrides: Record<string, CapabilityOverride>,
): CapabilityOverride | undefined {
  const merged = Object.entries(overrides)
    .filter(([pattern]) => matchesAny(id, [pattern]))
    .reduce<CapabilityOverride>((result, [, override]) => ({ ...result, ...override }), {})
  return Object.keys(merged).length > 0 ? merged : undefined
}

import { readFile } from "fs/promises"
import { matchesAny } from "./match"
import type { CapabilityOverride } from "./toV2"

export interface TlsConfig {
  cert?: string
  certFile?: string
  key?: string
  keyFile?: string
  passphrase?: string
}

/** Resolve a TLS config to PEM text, reading `certFile`/`keyFile`. */
export async function readTls(tls: TlsConfig): Promise<{ cert: string; key: string; passphrase?: string }> {
  const read = async (text: string | undefined, file: string | undefined) =>
    text ?? (await readFile(file!, "utf-8"))
  const [cert, key] = await Promise.all([read(tls.cert, tls.certFile), read(tls.key, tls.keyFile)])
  if (!cert.trim() || !key.trim()) throw new Error("certificate or key is empty")
  return { cert, key, ...(tls.passphrase !== undefined ? { passphrase: tls.passphrase } : {}) }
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

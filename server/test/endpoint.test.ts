import { expect, test } from "bun:test"
import { mkdtemp, writeFile } from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { EndpointConfigSchema } from "../src/config"
import { mergeCapabilities, resolveReferences, selectModels } from "../src/endpoint"

const endpoint = { baseUrl: "https://example.com", apiKey: "k", providerKey: "p" }
const models = ["prod/gpt-5", "prod/gpt-5-canary", "staging/gpt-5"].map((id) => ({ id }))

test("includeModels keeps matches, excludeModels wins", () => {
  expect(selectModels(models, undefined, []).length).toBe(3)
  expect(selectModels(models, ["prod/*"], ["*-canary"]).map((model) => model.id)).toEqual(["prod/gpt-5"])
  expect(selectModels(models, [], [])).toEqual([])
})

test("capability overrides merge in config order", () => {
  const overrides = { "gpt-*": { tools: false, temperature: true }, "gpt-5": { temperature: false } }
  expect(mergeCapabilities("gpt-5", overrides)).toEqual({ tools: false, temperature: false })
  expect(mergeCapabilities("claude", overrides)).toBeUndefined()
})

test("{file:} and {env:} references resolve with OpenCode's path rules", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "oclitellmac-ref-"))
  await writeFile(path.join(dir, "key.txt"), "  sk-secret\n")
  await writeFile(path.join(dir, "c.pem"), "CERT\n")
  const resolved = await resolveReferences(
    {
      ...endpoint,
      baseUrl: "https://{env:HOST}/v1",
      apiKey: "{file:key.txt}",
      providerOptions: {
        timeout: 5,
        headers: { "X-Team": "{env:TEAM}" },
        tls: { cert: `{file:${path.join(dir, "c.pem")}}`, key: "KEY $& $1" },
      },
    },
    dir,
    { HOST: "gw.example.com", TEAM: "a" },
  )
  expect(resolved.baseUrl).toBe("https://gw.example.com/v1")
  expect(resolved.apiKey).toBe("sk-secret")
  expect(resolved.providerOptions).toEqual({
    timeout: 5,
    headers: { "X-Team": "a" },
    tls: { cert: "CERT", key: "KEY $& $1" },
  })
  expect(await resolveReferences({ ...endpoint, apiKey: "plain" }, dir, {})).toEqual({ ...endpoint, apiKey: "plain" })
  const mixed = await resolveReferences(
    { ...endpoint, baseUrl: "{env:A}/{env:B}/{env:C}", apiKey: "{env:A}-{file:key.txt}-{env:A}" },
    dir,
    { A: "x", B: "y", C: "z" },
  )
  expect(mixed.baseUrl).toBe("x/y/z")
  expect(mixed.apiKey).toBe("x-sk-secret-x")
})

test("unresolvable references are errors, not empty values", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "oclitellmac-ref-"))
  await writeFile(path.join(dir, "empty.pem"), "\n")
  await expect(resolveReferences({ ...endpoint, apiKey: "{file:missing.txt}" }, dir, {})).rejects.toThrow("missing.txt")
  await expect(resolveReferences({ ...endpoint, apiKey: "{env:KEY}" }, dir, {})).rejects.toThrow("{env:KEY}")
  await expect(
    resolveReferences({ ...endpoint, providerOptions: { tls: { cert: "{file:empty.pem}", key: "K" } } }, dir, {}),
  ).rejects.toThrow("empty")
})

test("config validates the new endpoint options", () => {
  const parse = (extra: object) => EndpointConfigSchema.safeParse({ ...endpoint, ...extra }).success
  expect(parse({ providerOptions: { tls: { cert: "{file:c.pem}", key: "{file:c.key}" } } })).toBe(true)
  expect(parse({ providerOptions: { tls: { cert: "C", certFile: "/c", key: "K" } } })).toBe(false)
  expect(parse({ providerOptions: { tls: { cert: "C" } } })).toBe(false)
  expect(parse({ providerOptions: { cacheWarming: true } })).toBe(true)
  expect(parse({ providerOptions: { cacheWarming: { interval: "auto", duration: "30 minutes" } } })).toBe(true)
  expect(parse({ providerOptions: { cacheWarming: { every: "1m" } } })).toBe(false)
  expect(parse({ providerOptions: { headers: { "X-Team": "a" } } })).toBe(true)
  expect(parse({ providerOptions: { headers: { authorization: "Bearer x" } } })).toBe(false)
  expect(parse({ providerOptions: { headers: { "X-Api-Key": "x" } } })).toBe(false)
  expect(parse({ includeModels: ["prod/*"], excludeModels: ["*-canary"] })).toBe(true)
  expect(parse({ modelCapabilities: { "gpt-*": { tools: false, input: ["text", "image"] } } })).toBe(true)
  expect(parse({ modelCapabilities: { "gpt-*": { input: ["smell"] } } })).toBe(false)
  expect(parse({ modelCapabilities: { "gpt-*": { reasoning: true } } })).toBe(false)
})

test("new endpoint options default to no filtering and no overrides", () => {
  const parsed = EndpointConfigSchema.parse(endpoint)
  expect(parsed.includeModels).toBeUndefined()
  expect(parsed.excludeModels).toEqual([])
  expect(parsed.modelCapabilities).toEqual({})
})

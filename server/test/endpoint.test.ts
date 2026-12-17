import { expect, test } from "bun:test"
import { mkdtemp, writeFile } from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { EndpointConfigSchema } from "../src/config"
import { mergeCapabilities, readTls, selectModels } from "../src/endpoint"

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

test("TLS material is read from files or taken inline", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "oclitellmac-tls-"))
  await writeFile(path.join(dir, "c.pem"), "CERT")
  expect(await readTls({ certFile: path.join(dir, "c.pem"), key: "KEY", passphrase: "x" })).toEqual({
    cert: "CERT",
    key: "KEY",
    passphrase: "x",
  })
  await writeFile(path.join(dir, "empty.pem"), "")
  await expect(readTls({ certFile: path.join(dir, "empty.pem"), key: "KEY" })).rejects.toThrow()
  await expect(readTls({ certFile: path.join(dir, "missing.pem"), key: "KEY" })).rejects.toThrow()
})

test("config validates the new endpoint options", () => {
  const parse = (extra: object) => EndpointConfigSchema.safeParse({ ...endpoint, ...extra }).success
  expect(parse({ providerOptions: { tls: { certFile: "/c", keyFile: "/k" } } })).toBe(true)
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

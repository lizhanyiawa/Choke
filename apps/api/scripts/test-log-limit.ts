import assert from "node:assert/strict"

import Fastify from "fastify"

import { createLogLimiter } from "../src/log-limit"

let time = 0
const lines: Record<string, unknown>[] = []
const app = Fastify({
  logger: {
    hooks: { logMethod: createLogLimiter(() => time) },
    stream: { write: (line: string) => void lines.push(JSON.parse(line)) },
  },
})

for (let i = 0; i < 300; i += 1) app.log.info("flood")
assert.equal(lines.length, 200)

app.log.error(new Error("boom"))
assert.equal(lines.length, 201)
console.log("  ok  超额的日志被丢弃，错误另有额度")

time += 1000
app.log.info({ a: 1 }, "after")
assert.equal(lines.at(-1)?.dropped, 100)
assert.equal(lines.at(-1)?.a, 1)
assert.equal(lines.at(-1)?.msg, "after")
console.log("  ok  恢复后带上丢弃条数")

await app.close()

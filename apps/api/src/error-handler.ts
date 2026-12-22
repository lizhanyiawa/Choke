import type { FastifyError, FastifyReply, FastifyRequest } from "fastify"
import { ZodError } from "zod"

/** 统一的 404：未匹配路由也是 {ok:false,error}，前端不用再猜 Fastify 的默认结构 */
export function notFoundHandler(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({
    ok: false,
    error: { code: "not_found", message: "接口不存在" },
  })
}

/** 请求体解析失败（非法 JSON、空 body、超出限制等）都归成客户端输入错误 */
function isBodyParseError(error: FastifyError): boolean {
  return typeof error.code === "string" && error.code.startsWith("FST_ERR_CTP_")
}

/**
 * 查库失败的错误带着整条 SQL 和全部参数（可能是整份远征存档、邮箱、密码哈希），
 * 原样进日志又大又敏感：去掉参数、截短，保留数据库错误码和调用栈。
 */
function compactError(error: unknown) {
  const { name, message, stack, code, cause } = error as Error & { code?: string; cause?: Error & { code?: string } }
  const clip = (text: string | undefined) => text?.split("\nparams:")[0]!.slice(0, 500)
  const frames = stack?.split("\n").filter((line) => line.startsWith("    at ")).slice(0, 12) ?? []
  return {
    name,
    code: code ?? cause?.code,
    message: clip(message),
    cause: clip(cause?.message),
    // 首行保留消息，终端美化日志按它显示
    stack: [`${name}: ${clip(message)}`, ...frames].join("\n"),
  }
}

/** schema.parse() 抛的 ZodError 是客户端输入问题：回 400；500 统一脱敏，细节只写服务端日志。 */
export function handleError(error: FastifyError | ZodError, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof ZodError) {
    return reply.code(400).send({
      ok: false,
      error: {
        code: "bad_request",
        message: "请求参数不合法",
        details: error.flatten(),
      },
    })
  }
  const status = typeof error.statusCode === "number" ? error.statusCode : 500
  if (status >= 500) {
    request.log.error({ err: compactError(error) }, "unhandled server error")
    return reply.code(500).send({
      ok: false,
      error: {
        code: "internal",
        message: "服务器出错了",
      },
    })
  }
  const bodyError = isBodyParseError(error)
  return reply.code(status).send({
    ok: false,
    error: {
      code: bodyError ? "bad_request" : error.code || "bad_request",
      message: bodyError ? "请求体格式不正确" : error.message || "请求失败",
    },
  })
}

import type { FastifyReply } from "fastify"

/**
 * 只给与登录态无关、发版才会变的公共只读接口用，并且要在数据取到之后再调（免得把错误响应缓存住）。
 * 浏览器缓存 1 分钟、CDN 缓存 5 分钟，发版后最多旧这么久。
 */
export function publicCache(reply: FastifyReply) {
  // 前面的钩子已经定过缓存策略（例如正在清封存账号的 cookie）时不覆盖
  if (!reply.hasHeader("cache-control")) {
    reply.header("Cache-Control", "public, max-age=60, s-maxage=300")
  }
}

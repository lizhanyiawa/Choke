// 只给 API 服务进程用的环境默认值；index.ts 要在加载数据库之前引入
import "./dotenv"

process.env.DB_STATEMENT_TIMEOUT_MS ||= "15000"

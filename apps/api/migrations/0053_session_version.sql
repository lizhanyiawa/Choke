-- 会话版本号：重置密码时 +1，带旧版本号的登录态失效
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 0;

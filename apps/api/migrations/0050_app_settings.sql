-- 后台可改的运行设置（键值）。目前只有遥测保存天数 telemetry.retention_days，没有记录时用代码里的默认值。
CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

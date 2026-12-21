import { useEmailAuth } from "@/desk/login/useEmailAuth"
import { useT } from "@/i18n/messages"

/** 登录页里的邮箱表单：无外框大盒子包裹，原地平滑展开在操作区中。逻辑沿用 useEmailAuth */
export function EmailForm({
  onBeforeSubmit,
}: {
  /** 返回 false 时拦截提交（例如未勾选知情同意） */
  onBeforeSubmit?: () => boolean
}) {
  const t = useT()
  const {
    mode,
    switchMode,
    email,
    setEmail,
    password,
    setPassword,
    username,
    setUsername,
    busy,
    error,
    errorSeq,
    submit,
  } = useEmailAuth()

  return (
    <div className="lg-email">
      <div className="lg-seg" role="tablist" aria-label={t("email.tabsAria")}>
        {(["login", "register"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            disabled={busy}
            onClick={() => switchMode(value)}
          >
            {value === "login" ? t("email.login") : t("email.register")}
          </button>
        ))}
      </div>

      <form
        className="lg-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (onBeforeSubmit && !onBeforeSubmit()) return
          void submit()
        }}
      >
        {mode === "register" && (
          <label className="lg-field">
            <span className="bk-label">{t("email.nickname")}</span>
            <input
              className="bk-input"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              maxLength={24}
              placeholder={t("email.nicknamePh")}
            />
          </label>
        )}
        <label className="lg-field">
          <span className="bk-label">{t("email.email")}</span>
          <input
            className="bk-input"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            placeholder="you@example.com"
            required
          />
        </label>
        <label className="lg-field">
          <span className="bk-label">{t("email.password")}</span>
          <input
            className="bk-input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            minLength={8}
            placeholder={t("email.passwordPh")}
            required
          />
        </label>

        {error && (
          <p key={errorSeq} className="lg-error" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          className="lg-btn-primary lg-big"
          disabled={busy}
          aria-busy={busy || undefined}
          data-sfx="none"
        >
          {busy
            ? mode === "register"
              ? t("email.registering")
              : t("email.loggingIn")
            : mode === "register"
              ? t("email.registerGo")
              : t("email.login")}
        </button>
      </form>
    </div>
  )
}

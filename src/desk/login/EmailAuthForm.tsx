import { useEmailAuth } from "@/desk/login/useEmailAuth"
import "@/desk/login/login-page.css"
import { useT } from "@/i18n/messages"

/** 邮箱登录 / 注册：一条登录|注册切换 + 表单。成功后回到桌面（注册后会接着走新手引导） */
export function EmailAuthForm() {
  const t = useT()
  const { mode, switchMode, email, setEmail, password, setPassword, username, setUsername, code, setCode, codeButton, busy, error, errorSeq, submit } =
    useEmailAuth()

  return (
    <section className="login-block">
      <div className="login-tabs" role="tablist" aria-label={t("desk.login.tabsAria")} data-mode={mode}>
        {(["login", "register"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            disabled={busy}
            onClick={() => switchMode(value)}
          >
            {value === "login" ? t("desk.login.tabLogin") : t("desk.login.tabRegister")}
          </button>
        ))}
      </div>

      <form
        className="login-form"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        {mode === "register" && (
          <label className="login-field login-field--new">
            <span className="bk-label">{t("desk.login.nicknameOptional")}</span>
            <input
              className="bk-input"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              maxLength={24}
              placeholder={t("desk.login.nicknamePlaceholder")}
            />
          </label>
        )}
        <label className="login-field">
          <span className="bk-label">{t("desk.login.emailLabel")}</span>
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
        <label className="login-field">
          <span className="bk-label">{mode === "reset" ? t("email.newPassword") : t("desk.login.passwordLabel")}</span>
          <input
            className="bk-input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            minLength={8}
            placeholder={t("desk.login.passwordHint")}
            required
          />
        </label>
        {mode !== "login" && (
          <label className="login-field">
            <span className="bk-label">{t("email.code")}</span>
            <span className="login-code">
              <input
                className="bk-input"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
              />
              <button type="button" className="bk-btn bk-btn--ghost" disabled={codeButton.disabled} onClick={() => void codeButton.send()}>
                {codeButton.label}
              </button>
            </span>
          </label>
        )}

        {error && (
          <p key={errorSeq} className="login-error" role="alert">
            {error}
          </p>
        )}

        {/* 成败各有专属音效，按下去这一下不再叠默认的按键音 */}
        <button
          type="submit"
          className="bk-btn login-big"
          disabled={busy}
          aria-busy={busy || undefined}
          data-sfx="none"
        >
          {mode === "register"
            ? t(busy ? "desk.login.registering" : "desk.login.registerAndEnter")
            : mode === "reset"
              ? t(busy ? "email.resetting" : "email.resetGo")
              : t(busy ? "desk.login.loggingIn" : "desk.login.tabLogin")}
        </button>
        {mode !== "register" && (
          <button type="button" className="login-link" disabled={busy} onClick={() => switchMode(mode === "reset" ? "login" : "reset")}>
            {mode === "reset" ? t("email.backToLogin") : t("email.forgot")}
          </button>
        )}
      </form>
    </section>
  )
}

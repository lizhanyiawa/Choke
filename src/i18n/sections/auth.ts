import type { SectionDict } from "./types"

/**
 * 【欢迎页、登录页与协议提示】未登录时看到的页面。
 *
 * 目录：
 *    1. welcome.*  欢迎页
 *    2. login.*  登录页
 *    3. email.*  邮箱登录表单
 *    4. guest.*  游客登录
 *
 * 每条是 "key": { zh, en }，中英文紧挨着改；{name} 是插值占位符，两种语言必须写同样的占位符。
 */
export const auth = {
  // ───── 1. 欢迎页（welcome.*）─────
  "welcome.curtainAria": { zh: "Choke! 开场", en: "Choke! intro" },
  "welcome.skip": { zh: "跳过", en: "Skip" },
  "welcome.prompt": { zh: "点击任意处进入", en: "Click anywhere to enter" },
  "welcome.skipMain": { zh: "跳到主内容", en: "Skip to main content" },
  "welcome.homeAria": { zh: "Choke! 首页", en: "Choke! home" },
  "welcome.navAria": { zh: "页内导航", en: "On this page" },
  "welcome.navLoop": { zh: "玩法", en: "Gameplay" },
  "welcome.navRarity": { zh: "稀有度", en: "Rarity" },
  "welcome.login": { zh: "登录", en: "Log in" },
  "welcome.h1a": { zh: "收集 ", en: "Collect " },
  "welcome.h1b": { zh: " 玩家卡牌，组一支自己的战队。", en: " player cards and build your own squad." },
  "welcome.lead": {
    zh: "开包收卡，排出战队，带队走远征：选路线、遇事件、打回合制战斗。每张卡的原型都是真实的 osu! 玩家。",
    en: "Open packs, line up your squad, and lead it on expeditions: pick routes, meet events, and fight turn-based battles. Every card is based on a real osu! player.",
  },
  "welcome.loginOsu": { zh: "用 osu! 登录", en: "Log in with osu!" },
  "welcome.guest": { zh: "先以游客试玩", en: "Try as guest" },
  "welcome.loginEmail": { zh: "用邮箱登录", en: "Log in with email" },
  "welcome.loginDenied": {
    zh: "你在 osu! 授权页取消了授权，还没有登录。想继续的话，再点一次「用 osu! 登录」。",
    en: "You cancelled authorization on the osu! page, so you're not logged in yet. Tap \"Log in with osu!\" to try again.",
  },
  "welcome.loginFailed": {
    zh: "osu! 登录没有成功，请再试一次。",
    en: "osu! login didn't go through. Please try again.",
  },
  "welcome.heroHint": {
    zh: "用 osu! 登录后，通关序章并开启神秘卡包即可领取本体卡。游客也可以开包和战斗。",
    en: "Sign in with osu!, clear the prologue and open the Mystery Pack to claim your hero card. Guests can open packs and battle too.",
  },
  "welcome.loopTitle": { zh: "玩法循环，上手只需三步", en: "Three steps to get going" },
  "welcome.loopSub": {
    zh: "收集、构筑、对抗、变强，感受纯粹的打歌圈卡牌乐趣。告别死记硬背复杂规程，老少皆宜即点即开。",
    en: "Collect, build, battle, and grow. Pure card fun for the osu! crowd. No rote memorization, just tap and play.",
  },
  "welcome.step1Alt": { zh: "开包收集示意图", en: "Pack opening illustration" },
  "welcome.step2Alt": { zh: "组队出征示意图", en: "Squad deployment illustration" },
  "welcome.step3Alt": { zh: "拿奖励变强示意图", en: "Rewards and upgrades illustration" },
  "welcome.step1Title": { zh: "开包收集", en: "Open & collect" },
  "welcome.step1Body": {
    zh: "撕开数据卡包，邂逅全球 top 榜打手和同好。每张卡牌真实映射玩家最新战力与绝活，从百大巨星到你身边的群友都有可能抽中！",
    en: "Tear open a data pack and meet top players and fellow fans. Each card reflects a player's latest performance and signature skill. Anyone from the top-100 stars to the people in your own chat could be pulled!",
  },
  "welcome.step2Title": { zh: "组队出征", en: "Squad up" },
  "welcome.step2Body": {
    zh: "从 14 张总编队中挑选首发阵容，搭配准确率羁绊与手速连携，闯荡远征地图。合理调配先锋与终结位，关键回合发动绝活技能逆风翻盘。",
    en: "Pick your starters from a 14-card squad, pair accuracy bonds with tap-speed combos, and tackle expedition maps. Balance your frontliners and finishers, and unleash signature skills at key turns to come back from behind.",
  },
  "welcome.step3Title": { zh: "拿奖励变强", en: "Earn rewards, get stronger" },
  "welcome.step3Body": {
    zh: "远征结算获取奖励与卡包，升级卡面镀层，解锁更多图鉴与配队选择。没有强制打卡，成就里程碑与离线补给箱随时可领！",
    en: "Clear expeditions for rewards and packs, upgrade card plating, and unlock more codex entries and lineup options. No daily grind—achievements and offline supply crates wait for you!",
  },
  "welcome.rarityTitle": { zh: "七档稀有度，七种卡框", en: "Seven rarity tiers, seven card frames" },
  "welcome.raritySub": {
    zh: "从 COMMON 到 PRISMATIC，卡框颜色一眼能认；越往后越难抽到。",
    en: "From COMMON to PRISMATIC, each frame color is easy to spot. The higher the tier, the harder to pull.",
  },
  "welcome.freeTitle": { zh: "不用每天上线", en: "No need to log in every day" },
  "welcome.freeBody": {
    zh: "没有打卡上班的日常任务。补给箱会在你离线时攒东西，最多攒 3 天，回来一键领。",
    en: "No daily chores to clock in for. Supply crates keep filling while you're away, up to 3 days, and you can claim them in one tap.",
  },
  "welcome.betaBadge": { zh: "内测中", en: "In beta" },
  "welcome.betaTitle": { zh: "内测持续打磨中", en: "Still being polished in beta" },
  "welcome.betaText": {
    zh: "Choke! 是一款战队养成与轻 JRPG 远征网页游戏。如果你在体验中遇到问题，或者对卡牌、技能与远征节奏有想法，欢迎随时告诉我们。",
    en: "Choke! is a squad-building and light JRPG expedition web game. If you run into problems, or have ideas about cards, skills, or expedition pacing, tell us anytime.",
  },
  "welcome.betaMeta1": { zh: "战队养成", en: "Squad building" },
  "welcome.betaMeta2": { zh: "轻 JRPG 远征", en: "Light JRPG expeditions" },
  "welcome.betaMeta3": {
    zh: "亮暗双主题 · 电脑与手机均可游玩",
    en: "Light and dark themes · plays on desktop and mobile",
  },
  "welcome.betaEmail": { zh: "用邮箱登录 / 注册", en: "Log in or sign up with email" },
  "welcome.betaReplay": { zh: "再看一遍玩法", en: "Watch the gameplay again" },
  "welcome.footNote": {
    zh: "Choke! · 战队养成与轻 JRPG 远征",
    en: "Choke! · Squad building & light JRPG expeditions",
  },
  "welcome.footAria": { zh: "页脚", en: "Footer" },

  // ───── 2. 登录页（login.*）─────
  "login.title": { zh: "欢迎来到 Choke!", en: "Welcome to Choke!" },
  "login.sub": {
    zh: "收集以 osu! 玩家为原型的卡牌，组一支队伍，远征打到终点。",
    en: "Collect cards based on osu! players, build a squad, and push an expedition to the end.",
  },
  "login.osuHint": {
    zh: "首次登录会自动建号。通关序章后，开神秘卡包领取本体卡。",
    en: "Your first login creates an account. Clear the prologue and open the Mystery Pack to claim your hero card.",
  },
  "login.emailChoose": { zh: "用邮箱登录或注册", en: "Log in or sign up with email" },
  "login.guestHint": {
    zh: "游客可以开包和战斗。市场交易需要绑定 osu! 账号。",
    en: "Guests can open packs and battle. Link an osu! account to trade.",
  },
  "login.back": { zh: "其他登录方式", en: "Other ways to log in" },
  "login.welcomeLink": { zh: "欢迎页", en: "Welcome page" },

  // ───── 3. 邮箱登录表单（email.*）─────
  "email.tabsAria": { zh: "邮箱登录或注册", en: "Email log in or sign up" },
  "email.login": { zh: "登录", en: "Log in" },
  "email.register": { zh: "注册", en: "Sign up" },
  "email.nickname": { zh: "昵称（可选）", en: "Nickname (optional)" },
  "email.nicknamePh": { zh: "不填就用邮箱前缀", en: "Leave blank to use your email prefix" },
  "email.email": { zh: "邮箱", en: "Email" },
  "email.password": { zh: "密码", en: "Password" },
  "email.passwordPh": { zh: "至少 8 位", en: "At least 8 characters" },
  "email.loggingIn": { zh: "登录中…", en: "Logging in…" },
  "email.registering": { zh: "注册中…", en: "Signing up…" },
  "email.registerGo": { zh: "注册并进入", en: "Sign up and enter" },
  "email.code": { zh: "验证码", en: "Verification code" },
  "email.codeSend": { zh: "获取验证码", en: "Send code" },
  "email.codeSending": { zh: "发送中…", en: "Sending…" },
  "email.codeWait": { zh: "{seconds} 秒后重发", en: "Resend in {seconds}s" },
  "email.codeFailed": { zh: "验证码发送失败", en: "Could not send the code" },
  "email.forgot": { zh: "忘记密码？", en: "Forgot password?" },
  "email.backToLogin": { zh: "返回登录", en: "Back to log in" },
  "email.newPassword": { zh: "新密码", en: "New password" },
  "email.resetting": { zh: "重置中…", en: "Resetting…" },
  "email.resetGo": { zh: "重置密码并登录", en: "Reset password and log in" },

  // ───── 4. 游客登录（guest.*）─────
  "guest.default": { zh: "游客账户", en: "Guest account" },
  "guest.hint": {
    zh: "不绑定 osu!，直接试用桌面；游客没有本体卡",
    en: "Try the desk without linking osu!. Guests don't get a personal card.",
  },
  "guest.entering": { zh: "进入中…", en: "Entering…" },
  "guest.retry": { zh: "进入失败，点此重试", en: "Couldn't enter. Tap to retry." },
  "guest.failed": { zh: "游客登录失败，请稍后再试", en: "Guest login failed. Please try again later." },
} satisfies SectionDict

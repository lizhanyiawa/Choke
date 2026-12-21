import type { SectionDict } from "./types"

/**
 * 【任务、签到、成就】任务公告板、签到、osu! 每日谱面、成就与解锁通知。
 *
 * 目录：
 *    1. quests.*  任务公告板
 *    2. signin.*  每日签到
 *    3. osu.*  osu! 每日谱面
 *    4. achievements.*  成就
 *    5. achievementToast.*  成就 / 解锁通知条
 *
 * 每条是 "key": { zh, en }，中英文紧挨着改；{name} 是插值占位符，两种语言必须写同样的占位符。
 */
export const daily = {
  // ───── 1. 任务公告板（quests.*）─────
  "quests.title": { zh: "任务", en: "Quests" },
  "quests.viewAchievements": { zh: "查看成就", en: "View achievements" },
  "quests.loading": { zh: "正在读取任务……", en: "Loading quests…" },
  "quests.noSpot": { zh: "今天的推荐谱面现在看不了", en: "Today's recommended beatmap can't be shown right now" },
  "quests.claim": { zh: "领取", en: "Claim" },
  "quests.claimAria": { zh: "领取：{name}", en: "Claim: {name}" },
  "quests.claimed": { zh: "已领", en: "Claimed" },
  "quests.waitSignIn": { zh: "明日 4:00 可签", en: "Check in after 4:00 tomorrow" },
  "quests.go": { zh: "前往", en: "Go" },
  "quests.goAria": { zh: "前往：{name}", en: "Go: {name}" },

  // ───── 2. 每日签到（signin.*）─────
  "signin.title": { zh: "签到 · {month} 月", en: "Check-in · Month {month}" },
  "signin.signedBefore": { zh: "已签", en: "Signed" },
  "signin.signedAfter": { zh: "天", en: "days" },
  "signin.dayTitle": { zh: "{day} 号：{rewards}", en: "Day {day}: {rewards}" },
  "signin.dayAria": { zh: "{day} 号，{status}{special}", en: "Day {day}, {status}{special}" },
  "signin.stSigned": { zh: "已签", en: "signed" },
  "signin.stToday": { zh: "今天，还没签", en: "today, not checked in yet" },
  "signin.stMissed": { zh: "漏签", en: "missed" },
  "signin.stFuture": { zh: "还没到", en: "upcoming" },
  "signin.special": { zh: "，有特别奖励", en: ", special reward" },
  "signin.todayMark": { zh: "今", en: "Now" },
  "signin.today": { zh: "今天：", en: "Today: " },
  "signin.note": {
    zh: "金框是有特别奖励的日子，悬停日期可看当天奖励。漏签不能补。",
    en: "Gold frames mark days with special rewards; hover a day to see its rewards. Missed days can't be made up.",
  },
  "signin.calendar": { zh: "整月日历", en: "Full calendar" },
  "signin.calendarTitle": { zh: "{month} 月签到日历", en: "Check-in calendar · Month {month}" },
  "signin.week": { zh: "一 二 三 四 五 六 日", en: "Mo Tu We Th Fr Sa Su" },
  "signin.legendToday": { zh: "今天", en: "Today" },
  "signin.legendSpecial": { zh: "特别奖励", en: "Special reward" },
  "signin.nextSpecialShort": { zh: "{day} 号特别奖励", en: "Special on day {day}" },
  "signin.doneShort": { zh: "已签到，明天可领", en: "Checked in. Tomorrow:" },
  "signin.signedToday": { zh: "今日已签", en: "Checked in today" },
  "signin.nextSpecial": { zh: "下个特别日 {day} 号", en: "Next special: day {day}" },
  "signin.mileReady": { zh: "可领", en: "Ready" },
  "signin.mileAria": {
    zh: "签到里程碑「{name}」{progress}/{target}，去成就页查看",
    en: "Check-in milestone \"{name}\" {progress}/{target}. Open achievements",
  },
  "signin.expandMonth": { zh: "展开整月", en: "Show full month" },
  "signin.collapseMonth": { zh: "收起整月", en: "Show 7 days" },

  // ───── 3. osu! 每日谱面（osu.*）─────
  "osu.eyebrow": { zh: "今日推荐谱面", en: "Today's recommended beatmap" },
  "osu.subDefault": { zh: "Pass 就算，挂 NF 也行", en: "A pass counts. NF is fine." },
  "osu.ruleAcc": { zh: "准度 ≥ {n}%", en: "Accuracy ≥ {n}%" },
  "osu.ruleRank": { zh: "评级 ≥ {rank}", en: "Rank ≥ {rank}" },
  "osu.passedToday": { zh: "今天已通过", en: "Passed today" },
  "osu.claimReward": { zh: "领取奖励", en: "Claim reward" },
  "osu.rewardClaimed": { zh: "奖励已领", en: "Reward claimed" },
  "osu.passedToast": { zh: "通过了！奖励可以领了", en: "Passed! Your reward is ready to claim" },
  "osu.noScore": {
    zh: "还没找到你今天在这张谱面上的成绩，打完后稍等一会儿再检查",
    en: "No score from you on this beatmap today yet. Wait a moment after playing, then check again.",
  },
  "osu.notMet": { zh: "找到了成绩，但没达到条件", en: "Found your score, but it doesn't meet the requirements" },
  "osu.gotReward": { zh: "获得：{rewards}", en: "Received: {rewards}" },
  "osu.claimedToast": { zh: "已领取", en: "Claimed" },
  "osu.bindNote": { zh: "绑定 osu! 账号后才能检查成绩", en: "Link an osu! account to check your scores" },
  "osu.bind": { zh: "去绑定", en: "Link account" },
  "osu.viewOnOsu": { zh: "去 osu! 看谱面", en: "View on osu!" },
  "osu.play": { zh: "去 osu! 打", en: "Play on osu!" },
  "osu.checkScore": { zh: "检查成绩", en: "Check score" },
  "osu.checking": { zh: "检查中…", en: "Checking…" },
  "osu.cooldown": { zh: "检查（{s}s）", en: "Check ({s}s)" },
  "osu.checkNote": {
    zh: "打完回来点检查；通过后就能领奖。",
    en: "Come back and check after playing. Once it passes, you can claim the reward.",
  },
  "osu.milesTitle": { zh: "打歌里程碑", en: "Play milestones" },
  "osu.milesCount": { zh: "已通过 {n} 次", en: "Passed {n} times" },
  "osu.milesNext": { zh: "下一档", en: "Next tier" },
  "osu.milesReady": { zh: "可领", en: "Ready to claim" },
  "osu.milesTodo": { zh: "未达成", en: "not reached" },
  "osu.milesAll": { zh: "里程碑都领完了", en: "All milestones claimed" },
  "osu.mileAria": { zh: "{name}：{progress}/{target}，{state}", en: "{name}: {progress}/{target}, {state}" },
  "osu.doneNote": {
    zh: "今天已通过，每天 {time} 换新谱面",
    en: "Passed today. A new beatmap arrives daily at {time}.",
  },

  // ───── 4. 成就（achievements.*）─────
  "achievements.title": { zh: "成就", en: "Achievements" },
  "achievements.loading": { zh: "正在读取成就……", en: "Loading achievements…" },
  "achievements.progress": { zh: "已完成 {done} / {total}", en: "Completed {done} / {total}" },
  "achievements.claimCount": { zh: "一键领取 {n} 项", en: "Claim all ({n})" },
  "achievements.nothingToClaim": { zh: "没有可领的", en: "Nothing to claim" },
  "achievements.tabsAria": { zh: "成就分类", en: "Achievement categories" },
  "achievements.all": { zh: "全部", en: "All" },
  "achievements.listAria": { zh: "成就列表", en: "Achievement list" },
  "achievements.empty": { zh: "暂时没有成就。", en: "No achievements yet." },
  "achievements.meterTitle": {
    zh: "已领 {claimed} 项 · 达成待领 {ready} 项",
    en: "{claimed} claimed · {ready} ready to claim",
  },
  "achievements.consoleTitle": { zh: "成就进度", en: "Progress" },
  "achievements.reached": { zh: "已达成 {n} / {total}", en: "Reached {n} / {total}" },
  "achievements.tierReady": { zh: "待领取", en: "Ready to claim" },
  "achievements.tierActive": { zh: "进行中", en: "In progress" },
  "achievements.tierActiveGroup": { zh: "进行中 · {group}", en: "In progress · {group}" },
  "achievements.tierDone": { zh: "已达成", en: "Completed" },

  // ───── 5. 成就 / 解锁通知条（achievementToast.*）─────
  "achievementToast.unlocked": { zh: "成就解锁", en: "Achievement unlocked" },
  "achievementToast.hiddenUnlocked": { zh: "隐藏成就解锁", en: "Hidden achievement unlocked" },
  "achievementToast.featureUnlocked": { zh: "功能解锁", en: "Feature unlocked" },
} satisfies SectionDict

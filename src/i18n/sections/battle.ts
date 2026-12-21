import type { SectionDict } from "./types"

/**
 * 【战斗】战斗界面的提示与错误。
 *
 * 目录：
 *    1. fight.*  战斗
 *
 * 每条是 "key": { zh, en }，中英文紧挨着改；{name} 是插值占位符，两种语言必须写同样的占位符。
 */
export const battle = {
  // ───── 1. 战斗（fight.*）─────
  "fight.resyncGone": {
    zh: "服务端已经没有这场战斗了，请返回地图重新进入",
    en: "The server no longer has this battle. Go back to the map and re-enter.",
  },
  "fight.resynced": {
    zh: "操作和服务端进度对不上，已按服务端的进度恢复",
    en: "Your actions didn't match the server's progress, so it was restored from the server.",
  },
  "fight.gone": {
    zh: "这场战斗在服务器上已经不存在，请返回地图重新进入",
    en: "This battle no longer exists on the server. Go back to the map and re-enter.",
  },
  "fight.syncing": {
    zh: "正在同步服务器进度，稍等一下再出招",
    en: "Syncing with the server. Wait a moment before acting.",
  },
  "fight.unsaved": {
    zh: "有操作还没保存到服务器，先点上方横幅的「重试上传」",
    en: "Some actions aren't saved yet. Tap \"Retry upload\" in the banner above first.",
  },
  "fight.exitLabel": { zh: "返回地图", en: "Back to map" },
  "fight.unsavedTitle": { zh: "操作未保存", en: "Actions not saved" },
  "fight.stateBad": { zh: "战斗状态异常", en: "Battle state error" },
  "fight.pendingSteps": { zh: "（还有 {n} 步没传到服务器）", en: " ({n} steps not uploaded yet)" },
  "fight.retryUpload": { zh: "重试上传", en: "Retry upload" },
  "fight.lostNote": {
    zh: "战败了。同种子重来不会惩罚，队伍血量回到进入本场前。",
    en: "Defeated. Retrying with the same seed carries no penalty; team HP goes back to what it was before entering.",
  },
  "fight.recording": { zh: "正在记录战果……", en: "Recording result…" },
  "fight.continue": { zh: "继续前进", en: "Continue" },
  "fight.retrySeed": { zh: "免费重试本战（不丢进度）", en: "Retry same seed" },
  "fight.abandon": { zh: "放弃远征（清空全部奖励）", en: "Abandon expedition" },
  "fight.missingCards": {
    zh: "出征卡池缺少 {n} 张阵容卡，本地局面可能和服务端不一致。",
    en: "The squad pool is missing {n} lineup cards, so the local board may not match the server.",
  },
  "fight.missingHint": {
    zh: "请返回地图后重新进入这场战斗；如果仍然出现，请刷新页面。",
    en: "Go back to the map and re-enter this battle. If it still happens, refresh the page.",
  },
  "fight.loading": { zh: "正在载入战斗舞台…", en: "Loading battle stage…" },
  "fight.leaveTitle": { zh: "离开战斗？", en: "Leave battle?" },
  "fight.leaveBody": {
    zh: "有几步操作还没存到服务端。现在离开会丢掉这些操作。",
    en: "Some actions haven't been saved to the server yet. Leaving now will discard them.",
  },
  "fight.stay": { zh: "继续战斗", en: "Keep fighting" },
  "fight.leave": { zh: "确认离开", en: "Leave" },
  "fight.tierNormal": { zh: "常规", en: "Normal" },
  "fight.tierElite": { zh: "精英", en: "Elite" },
  "fight.winRecorded": { zh: "本场 ★ {n}，战果已记录", en: "★ {n} this battle, result recorded" },
  "fight.defeated": {
    zh: "击败 {name}（{title}）· {tier} · {element}",
    en: "Defeated {name} ({title}) · {tier} · {element}",
  },
  "fight.lootThis": { zh: "本场战利品（到结算时发放）", en: "Battle loot (granted at settlement)" },
  "fight.noDrop": { zh: "这场没有掉落", en: "No drops this battle" },
  "fight.totalPending": { zh: "远征累计攒下", en: "Expedition loot so far" },
  "fight.noneYet": { zh: "还没有", en: "None yet" },
} satisfies SectionDict

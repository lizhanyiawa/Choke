import type { SectionDict } from "./types"

/**
 * 【新手引导】阿圈的全部台词、引导浮窗按钮、邀请函、功能锁提示与解锁通知。
 * 台本结构（目标、触发规则、步骤顺序）在 src/tutorial/script.json，那里只存 textKey，文字全部在这里。
 *
 * 目录：
 *    1. 角色与浮窗通用文案（tutorial.character.* / tutorial.ui.* / tutorial.skip.* / tutorial.portrait.*）
 *    2. Step 1  welcome          欢迎与邀请函          台词 + 邀请函（tutorial.welcome.* / tutorial.invite.*）
 *    3. Step 2  gacha-entry      找到发牌按钮          （tutorial.gachaEntry.*）
 *    4. Step 3  gacha-open       撕开第一包            （tutorial.gachaOpen.*，含旁白）
 *    5. Step 4  album            翻开卡册              （tutorial.album.*）
 *    6. Step 5  album-detail     打开卡牌详情          （tutorial.albumDetail.*）
 *    7. Step 6  card-train       职业、经验池与洗技能  （tutorial.cardTrain.*）
 *    8. Step 7  expedition-entry 远征入口与出征准备    （tutorial.expeditionEntry.*）
 *    9. Step 8  prologue         序章配队与战斗        （tutorial.prologue.*）
 *   10. Step 9  graduation       毕业与新功能解锁      （tutorial.graduation.*）
 *   11. 首次打开面板的提示（tutorial.hint.*）
 *   12. 面板提示气泡（tutorial.panelHint.*）
 *   13. 桌面物件与功能的锁提示（tutorial.lock.* / tutorial.feature.*）
 *   14. 解锁通知条（tutorial.toast.*）
 *
 * 台词里的『』「」是游戏内高亮写法，中英文各自保留；台词按 script.json 里的顺序编号（.1 .2 …）。
 * 每条是 "key": { zh, en }，中英文紧挨着改；{name} 是插值占位符，两种语言必须写同样的占位符。
 */
export const tutorial = {
  // ───── 1. 角色与浮窗通用文案 ─────
  "tutorial.character.name": { zh: "发牌员 · 阿圈", en: "Dealer · A-Quan" },
  "tutorial.character.title": { zh: "Choke! 发牌员", en: "Choke! Dealer" },
  "tutorial.portrait.alt": { zh: "引导角色立绘", en: "Guide portrait" },

  "tutorial.ui.dialogName": { zh: "新手教程", en: "Tutorial" },
  "tutorial.ui.dialogLabel": {
    zh: "教程对话，按回车或空格继续",
    en: "Tutorial dialogue. Press Enter or Space to continue",
  },
  "tutorial.ui.pillWaiting": { zh: "等你打完序章", en: "Waiting for you to clear the Prologue" },
  "tutorial.ui.pillExpand": { zh: "展开教程", en: "Expand tutorial" },
  "tutorial.ui.collapse": { zh: "收起", en: "Collapse" },
  "tutorial.ui.skip": { zh: "跳过教程", en: "Skip tutorial" },
  "tutorial.ui.finish": { zh: "完成教程", en: "Finish tutorial" },
  "tutorial.ui.next": { zh: "继续", en: "Next" },
  "tutorial.ui.pressNext": { zh: "点击按钮继续", en: "Press the button to continue" },
  "tutorial.ui.targetMissing": { zh: "没找到目标", en: "Can't find the target" },
  "tutorial.ui.backToStep": { zh: "回到当前步骤", en: "Back to this step" },
  "tutorial.ui.closePanelFirst": { zh: "先关上这个面板", en: "Close this panel first" },
  "tutorial.ui.clickGlow": { zh: "点一下发光的地方", en: "Click the glowing spot" },
  "tutorial.ui.followHint": { zh: "按提示操作", en: "Follow the hint" },

  "tutorial.skip.label": { zh: "跳过新手教程", en: "Skip the tutorial" },
  "tutorial.skip.title": { zh: "跳过新手教程？", en: "Skip the tutorial?" },
  "tutorial.skip.body": {
    zh: "会直接完成教程、补到 Lv.3，并发放新手奖励。",
    en: "This finishes the tutorial right away, lifts you to Lv.3 and hands out the starter rewards.",
  },
  "tutorial.skip.yes": { zh: "确定跳过", en: "Skip it" },
  "tutorial.skip.no": { zh: "继续教程", en: "Keep going" },

  // ───── 2. Step 1 · welcome 欢迎与邀请函 ─────
  "tutorial.welcome.1": {
    zh: "哟，新面孔。欢迎来到 Choke! —— 把 osu! 玩家做成卡牌的地方。我是发牌员阿圈。",
    en: "Hey, new face. Welcome to Choke! — where osu! players become cards. I'm A-Quan, your dealer.",
  },
  "tutorial.welcome.2": {
    zh: "先拆开桌上那封带火漆的邀请函，把新手礼包领了。之后就是撕包收卡、看卡册，然后上对战垫出征。",
    en: "First, open the wax-sealed invitation letter on the desk and claim your starter pack. After that you'll tear open packs, browse the Album, then step onto the Battle Mat and head out on an expedition.",
  },
  // 邀请函（src/desk/panels/invite/InviteLetter.tsx）
  // @generated-begin invite
  "tutorial.invite.letterTitle": {
    zh: "邀请函",
    en: "Invitation letter",
  },
  "tutorial.invite.letterStowed": {
    zh: "邀请函收进了抽屉",
    en: "Invitation letter tucked into the drawer",
  },
  "tutorial.invite.letterOpenedAria": {
    zh: "邀请函（已拆开），点开再读一遍",
    en: "Invitation letter (opened). Click to read it again",
  },
  "tutorial.invite.letterSealedAria": {
    zh: "邀请函，点开拆封",
    en: "Invitation letter. Click to open it",
  },
  "tutorial.invite.letterOpenedHint": {
    zh: "邀请函（已拆开）：点开再读一遍，拖回桌面",
    en: "Invitation letter (opened): click to read again, drag back to the desk",
  },
  "tutorial.invite.letterSealedHint": {
    zh: "邀请函：点开拆封，拖回桌面",
    en: "Invitation letter: click to open, drag back to the desk",
  },
  "tutorial.invite.claimFailed": {
    zh: "领取失败，请稍后再试",
    en: "Couldn't claim it. Please try again later.",
  },
  "tutorial.invite.backToDesk": {
    zh: "返回桌面",
    en: "Back to desk",
  },
  "tutorial.invite.claiming": {
    zh: "领取中…",
    en: "Claiming…",
  },
  "tutorial.invite.claimStarter": {
    zh: "领取新手礼包",
    en: "Claim starter gift",
  },
  "tutorial.invite.packStarter": {
    zh: "新手卡包",
    en: "Starter Pack",
  },
  "tutorial.invite.packGolden": {
    zh: "黄金卡包",
    en: "Golden Pack",
  },
  "tutorial.invite.packMystery": {
    zh: "神秘卡包",
    en: "Mystery Pack",
  },
  "tutorial.invite.packCount": {
    zh: "{count} 个{name}",
    en: "{count} × {name}",
  },
  "tutorial.invite.deliveredEyebrow": {
    zh: "入席礼 · 已交付",
    en: "Welcome gift · Delivered",
  },
  "tutorial.invite.deliveredTitle": {
    zh: "新手礼包已存入背包",
    en: "Starter gift stored in your backpack",
  },
  "tutorial.invite.deliveredBody": {
    zh: "新手卡包与黄金卡包已备妥，合上信函后即可按下桌中的红色发牌按钮派发拆封；神秘卡包将在序章通关后解锁开启。",
    en: "Your Starter and Golden Packs are ready. Close the letter and press the red deal button on the desk to deal and open them. The Mystery Pack unlocks after you clear the Prologue.",
  },
  "tutorial.invite.closeToDeal": {
    zh: "合上信函，前往发牌",
    en: "Close the letter and go deal",
  },
  "tutorial.invite.returnedEyebrow": {
    zh: "再致 · 邀请函",
    en: "Once more · Invitation letter",
  },
  "tutorial.invite.returnedTitle": {
    zh: "{username}，这封信函去而复返",
    en: "{username}, this letter found its way back",
  },
  "tutorial.invite.returnedBody": {
    zh: "即便被拂出桌沿，这封带着火漆的邀请函依然回到你的面前——我们仍期待你的入席。",
    en: "Even after being swept off the edge of the desk, this wax-sealed invitation has found its way back to you. We still look forward to seeing you at the table.",
  },
  "tutorial.invite.returnedAchievement": {
    zh: "成就「扔不掉的邀请函」已记入成就页",
    en: "Achievement “The Invitation You Can't Throw Away” has been added to the Achievements page",
  },
  "tutorial.invite.returnedUnclaimed": {
    zh: "随函附赠的新手礼包尚未领取：{starterSummary}。",
    en: "The starter gift enclosed with this letter is still unclaimed: {starterSummary}.",
  },
  "tutorial.invite.registerEyebrow": {
    zh: "入座登记",
    en: "Seat registration",
  },
  "tutorial.invite.loginSignup": {
    zh: "登录 / 注册",
    en: "Log in / Sign up",
  },
  "tutorial.invite.jumpingToOsu": {
    zh: "正在前往 osu!…",
    en: "Heading to osu!…",
  },
  "tutorial.invite.loginWithOsu": {
    zh: "用 osu! 登录",
    en: "Log in with osu!",
  },
  "tutorial.invite.firstLoginNote": {
    zh: "首次登录会自动建号。通关序章后，开神秘卡包领取本体卡。",
    en: "Your first login creates an account. Clear the prologue and open the Mystery Pack to claim your hero card.",
  },
  "tutorial.invite.orEmail": {
    zh: "或者用邮箱",
    en: "Or use email",
  },
  "tutorial.invite.backToLetter": {
    zh: "返回邀请函",
    en: "Back to invitation",
  },
  "tutorial.invite.officialEyebrow": {
    zh: "致各位 osu! 玩家 · 正式邀请函",
    en: "To all osu! players · Official invitation",
  },
  "tutorial.invite.officialTitle": {
    zh: "诚邀入席 Choke!",
    en: "Take a seat at Choke!",
  },
  "tutorial.invite.officialPitch": {
    zh: "在这里，每一位 osu! 玩家都将化作桌面上的卡牌——拆包收录、编组阵容，并以实力在远征中交锋。",
    en: "Here, every osu! player becomes a card on the desk. Open packs to collect, build your lineup, and prove yourself in expeditions.",
  },
  "tutorial.invite.officialOffer": {
    zh: "使用 osu! 账号入席后，我们将依据你的公开排名与游玩数据为你铸造专属本体卡，并随函奉上一份新手礼包。",
    en: "Take your seat with an osu! account and we'll forge a signature card just for you from your public rank and play data, with a starter gift enclosed.",
  },
  "tutorial.invite.statPlayerPool": {
    zh: "玩家卡池",
    en: "Player card pool",
  },
  "tutorial.invite.statRarityTiers": {
    zh: "品质档位",
    en: "Rarity tiers",
  },
  "tutorial.invite.statPackTypes": {
    zh: "卡包种类",
    en: "Pack types",
  },
  "tutorial.invite.guestSeat": {
    zh: "先以游客身份入席",
    en: "Take a seat as a guest first",
  },
  "tutorial.invite.seatedEyebrow": {
    zh: "入席函 · 席位已备",
    en: "Invitation · Seat reserved",
  },
  "tutorial.invite.seatedTitle": {
    zh: "{username}，欢迎正式入席",
    en: "{username}, welcome to the table",
  },
  "tutorial.invite.seatedHero": {
    zh: "绑定 osu! 账号即可拥有专属本体卡。通关「序章」后，可开启背包中的神秘卡包迎取。",
    en: "Link an osu! account to get your own signature card. After clearing the “Prologue”, open the Mystery Pack in your backpack to claim it.",
  },
  "tutorial.invite.seatedDeal": {
    zh: "通过桌面发牌按钮派发卡包并拆封；所得卡牌将自动录入卡册，全卡池图鉴亦可在卡册内查阅。",
    en: "Deal packs with the desk's deal button and open them. The cards go straight into your album, where you can also browse the full codex.",
  },
  "tutorial.invite.seatedBattleMat": {
    zh: "前往桌面「对战垫」进入地图台，在出征准备页使用「一键配队」即可迅速整备阵容出发。",
    en: "Head to the “Battle Mat” on the desk to enter the map table, then use “Auto lineup” on the expedition prep page to set up your team fast.",
  },
  "tutorial.invite.seatedGift": {
    zh: "随函赠礼：{starterSummary}。",
    en: "Gift enclosed: {starterSummary}.",
  },
  "tutorial.invite.archivedEyebrow": {
    zh: "邀请函 · 已归档",
    en: "Invitation letter · Archived",
  },
  "tutorial.invite.archivedTitle": {
    zh: "{username}，席位始终为你保留",
    en: "{username}, your seat is always reserved",
  },
  "tutorial.invite.archivedGift": {
    zh: "新手礼包已悉数存入背包，你可随时通过桌上的发牌按钮派发卡包。",
    en: "Your starter gift is fully stored in your backpack. You can deal packs anytime with the deal button on the desk.",
  },
  "tutorial.invite.archivedKeep": {
    zh: "这封信函将作为入席凭证留在桌面上。",
    en: "This letter stays on the desk as your proof of seating.",
  },
  "tutorial.invite.closeLetter": {
    zh: "合上邀请函",
    en: "Close invitation letter",
  },
  "tutorial.invite.signature": {
    zh: "—— Choke! 发牌员",
    en: "— Choke! Dealer",
  },
  "tutorial.invite.welcomeToTeam": {
    zh: "Choke! · 欢迎入队",
    en: "Choke! · Welcome to the team",
  },
  "tutorial.invite.cardsTenThousand": {
    zh: "{n} 万+",
    en: "{n}0k+",
  },
  // @generated-end invite

  // ───── 3. Step 2 · gacha-entry 找到发牌按钮 ─────
  "tutorial.gachaEntry.1": {
    zh: "看到桌中间那颗红色发牌按钮了吗？按一下，新手卡包就会发到桌上。",
    en: "See the red Deal button in the middle of the desk? Press it and your starter pack lands on the table.",
  },
  "tutorial.gachaEntry.2": {
    zh: "第一包算我的。手气这东西，越紧张越 choke。",
    en: "The first pack's on me. Luck is funny that way — the more nervous you get, the more you choke.",
  },

  // ───── 4. Step 3 · gacha-open 撕开第一包 ─────
  "tutorial.gachaOpen.1": {
    zh: "点一下桌上的卡包，抓住右上角的撕条往左一拉就能拆开；桌上没包就再按发牌按钮。",
    en: "Click a pack on the desk, grab the tear strip at the top right and pull it left to open it. No pack on the desk? Press the Deal button again.",
  },
  "tutorial.gachaOpen.2": {
    zh: "每张卡都有职业和 2 个技能；重复的卡以后可以分解，也可以拿去升命座。",
    en: "Every card has a job and 2 skills. Duplicates can be dismantled later, or used to raise Constellations.",
  },
  // 旁白：攒到第 1 次开包时在旁边说一句，不挡操作
  "tutorial.gachaOpen.aside1.1": {
    zh: "第一包开完了。收好卡，我们去翻翻卡册。",
    en: "That's your first pack. Keep those cards safe — let's go flip through the Album.",
  },

  // ───── 5. Step 4 · album 翻开卡册 ─────
  "tutorial.album.1": {
    zh: "刚开的卡已经收进卡册了。去点桌上的卡册，把它翻开。",
    en: "The cards you just opened are already in the Album. Click the Album on the desk to flip it open.",
  },

  // ───── 6. Step 5 · album-detail 打开卡牌详情 ─────
  "tutorial.albumDetail.1": {
    zh: "点一下发光的那张卡，打开详情看看怎么养成。",
    en: "Click the glowing card to open its details and see how to train it.",
  },

  // ───── 7. Step 6 · card-train 职业、经验池与洗技能 ─────
  // 备用台词：卡牌详情没开着时（刷新或被关掉），先引导玩家点回详情
  "tutorial.cardTrain.closed.1": {
    zh: "先打开卡册并点开一张卡牌的详情，我们再接着看经验池和职业养成。",
    en: "Open the Album and click into a card's details first, then we'll look at the EXP pool and jobs.",
  },
  "tutorial.cardTrain.1": {
    zh: "卡牌分坦克、战士、法师、辅助四类职业；用克制属性打敌人弱点，能更快击破弱点盾。",
    en: "Cards come in four jobs: Tank, Warrior, Mage and Support. Hit an enemy's Weakness with a counter element to break its Weakness shield faster.",
  },
  "tutorial.cardTrain.2": {
    zh: "经验池是全队共用的，远征打节点拿到的经验都会存进这里，随时可以分给任意一张卡升级。",
    en: "The EXP pool is shared by the whole squad. All the EXP you earn clearing expedition nodes is stored here, and you can hand it to any card to level it up whenever you like.",
  },
  "tutorial.cardTrain.3": {
    zh: "刷到不顺手的技能，可以在技能栏花碎片和金币「洗技能」，每洗 5 次还有一次自选保底。",
    en: "Stuck with a skill you don't like? In the skill bar you can spend Shards and coins to “Reroll Skill”, and every 5 rerolls you get a pick-your-own guarantee.",
  },

  // ───── 8. Step 7 · expedition-entry 远征入口与出征准备 ─────
  "tutorial.expeditionEntry.1": {
    zh: "这一步聊完你就升到 Lv.3 了。接下来去点桌上的「对战垫」进入地图台：选图 → 分配点数与配队 → 出征打节点。",
    en: "Once we finish this chat you'll hit Lv.3. Next, click the “Battle Mat” on the desk to reach the map table: pick a map → assign points and lineup → head out and clear nodes.",
  },
  "tutorial.expeditionEntry.2": {
    zh: "出征准备页可以把点数配给卡槽、AP 上限和稀有度权限，每张图也会限制单场同时上场的数量（序章单场最多上场 4 张）。前期先把 AP 点够，稀有度权限可以慢慢再开。",
    en: "On the expedition prep page you can put points into card slots, the AP cap and the Rarity limit. Each map also caps how many cards can be on the field at once (the Prologue allows 4). Fill up AP first; the Rarity limit can wait.",
  },
  "tutorial.expeditionEntry.3": {
    zh: "出发后出征阵容会锁定，途中强化不生效，参战卡也不能分解或融合。战斗里留意敌方意图、用克制技能破盾，AP 花完记得点「结束回合」。",
    en: "Once you set out, the lineup is locked, mid-run boosts don't apply, and cards in the run can't be dismantled or fused. In a fight, watch the enemy's intent, break shields with counter skills, and remember to press “End turn” when your AP runs out.",
  },
  "tutorial.expeditionEntry.4": {
    zh: "现在点开桌上的「对战垫」，从「序章 · 鼠标萌新与神秘 MP 房」开始你的第一次远征吧。",
    en: "Now open the “Battle Mat” on the desk and start your first expedition with “Prologue — Mouse Newbie and the Mystery MP Room”.",
  },

  // ───── 9. Step 8 · prologue 序章配队与战斗（等外部流程，顶部小条）─────
  "tutorial.prologue.1": {
    zh: "序章要带满 8 张卡（单场最多上场 4 张，其余作替补），在出征准备页点「一键配队」就能快速排满；有人倒下时可以换替补上场。",
    en: "The Prologue needs a full 8 cards (up to 4 on the field, the rest on the bench). Press “Auto lineup” on the prep page to fill the squad fast; when someone goes down, swap in a bench card.",
  },
  "tutorial.prologue.2": {
    zh: "序章的战斗顶部会常驻战术提示。打完「序章 · 鼠标萌新与神秘 MP 房」回到桌面，教程就会自动继续。",
    en: "The Prologue keeps a tactics tip pinned at the top of each fight. Clear “Prologue — Mouse Newbie and the Mystery MP Room”, come back to the desk, and the tutorial carries on by itself.",
  },

  // ───── 10. Step 9 · graduation 毕业与新功能解锁 ─────
  "tutorial.graduation.1": {
    zh: "背包、图鉴、分解、融合、任务公告板以及更多远征章节都已经解锁了。第一次打开它们时，我会在面板顶上提一句。",
    en: "Backpack, Codex, Dismantle, Fuse, the Quest Board and more expedition chapters are now unlocked. The first time you open each one, I'll drop a quick note at the top of the panel.",
  },
  "tutorial.graduation.2": {
    zh: "如果你还没绑定 osu! 账号，可以去工作证面板绑定；序章通关后，背包里的神秘卡包就能拆出你的本体卡。",
    en: "If you haven't linked your osu! account yet, do it from the ID badge panel. Once you clear the Prologue, the Mystery Pack in your backpack will open up your own player card.",
  },
  "tutorial.graduation.3": {
    zh: "另外提一句：目前还在测试阶段，拟物桌面仍在打磨中，推荐使用扁平界面（顶部可直接切换），操作更加顺畅。一路 Full Combo，别 choke。",
    en: "One more thing: since we're still in testing and the desk view is still being polished, we recommend using the flat view (switchable from the top bar) for smoother controls. Keep that Full Combo going, and don't choke.",
  },

  // ───── 11. 首次打开面板的提示 ─────
  "tutorial.hint.backpack.1": {
    zh: "这是你的背包。卡包、碎片、金币和精华都收在格子里，选中一格，右边会写清楚它的用途；卡包格可以直接『去抽卡』。",
    en: "This is your Backpack. Packs, Shards, coins and essence all sit in slots; select one and its use is written on the right. Pack slots can jump straight to 『Open packs』.",
  },
  "tutorial.hint.backpack.2": {
    zh: "神秘卡包只出你的本体卡，绑定 osu! 账号后才会发下来。",
    en: "The Mystery Pack only contains your own player card, and it's handed out once you link your osu! account.",
  },
  "tutorial.hint.battle.1": {
    zh: "在上方切换地图分类，点章节卡看队伍要求和通关进度。选好后点『出征准备』，就能挑卡出发。",
    en: "Switch map categories at the top and click a chapter card to see squad requirements and clear progress. When you're set, press 『Prepare expedition』 to pick your cards and head out.",
  },
  "tutorial.hint.battle.2": {
    zh: "出发后地图会铺在桌上；没走完也能先收起，下次点对战垫接着走。奖励攒到最后一次结算才发。",
    en: "After you set out, the map spreads across the desk. You can put it away unfinished and pick it up again from the Battle Mat. Rewards are only paid out at the final settlement.",
  },
  "tutorial.hint.codex.1": {
    zh: "这是图鉴。所有卡都在这本收集册里：亮着的是你收集到的，暗下去的剪影是还没见过的。",
    en: "This is the Codex. Every card lives in this collection book: lit ones are what you've collected, and the dark silhouettes are ones you haven't seen yet.",
  },
  "tutorial.hint.codex.2": {
    zh: "左页顶上是收集进度。图鉴只读，养成还是在卡册里做；翻页点页脚的「上一页」「下一页」，或者按键盘左右键。书边的书签能翻回卡册。",
    en: "Collection progress sits at the top of the left page. The Codex is read-only; training still happens in the Album. To turn pages, use “Previous page” and “Next page” in the footer, or the keyboard's left and right keys. The bookmark on the edge flips back to the Album.",
  },
  "tutorial.hint.market.1": {
    zh: "这是市场。在售的卡立在展柜里，价签上是价格；右边是你的金币和自己上架的卡。",
    en: "This is the Market. Cards for sale stand in the display case with their prices on the tags; on the right are your coins and the cards you've listed.",
  },
  "tutorial.hint.market.2": {
    zh: "要上架，把桌上或卡册里的卡拖到右边的上架台。买下前会再问你一次，买了不能退。",
    en: "To list a card, drag it from the desk or Album onto the listing stand on the right. You'll be asked once more before buying, and purchases can't be refunded.",
  },
  "tutorial.hint.marketLocked.1": {
    zh: "可以先逛逛市场。上架和购买前需要绑定 osu! 账号。",
    en: "Feel free to browse the Market first. You need to link an osu! account before listing or buying.",
  },
  "tutorial.hint.marketLocked.2": {
    zh: "绑定入口在账号的工作证面板里，绑好就能回来买卖。",
    en: "The link option is in the ID badge panel under Account. Once that's done, come back and trade.",
  },
  "tutorial.hint.account.1": {
    zh: "这是你的工作证：头像、CHOKE ID 和等级都在上面；右边是登录绑定和设置，没绑定 osu! 的话从这里绑。",
    en: "This is your ID badge: avatar, CHOKE ID and level are all on it. On the right are login linking and settings — if you haven't linked osu! yet, do it from here.",
  },
  "tutorial.hint.account.2": {
    zh: "金币和精华在背包里，邮件在顶栏，签到、成就和 osu! 每日谱面钉在任务公告板上。",
    en: "Coins and essence are in the Backpack, mail is in the top bar, and check-ins, achievements and the osu! daily beatmap are pinned on the Quest Board.",
  },
  "tutorial.hint.quests.1": {
    zh: "这是任务公告板。点一下盖章的告示，或往下拉到「松手揭下」再松手，就能领奖。领奖后，弹窗会列出这次拿到的奖励。",
    en: "This is the Quest Board. Click a stamped notice, or pull down until it says “Release to tear off” and let go, to claim the reward. Afterwards a popup lists what you got.",
  },
  "tutorial.hint.quests.2": {
    zh: "右边钉着签到表和 osu! 每日谱面，每天来盖一个章。",
    en: "The check-in sheet and the osu! daily beatmap are pinned on the right. Come by every day and stamp one.",
  },
  "tutorial.hint.shop.1": {
    zh: "这是商店小摊位。左边货架上选好数量就能买，买不了的会写清楚还差什么。",
    en: "This is the Shop stall. Pick a quantity from the shelf on the left to buy; if you can't buy something, it tells you exactly what's missing.",
  },
  "tutorial.hint.shop.2": {
    zh: "买下的东西摆在右边柜台上：盲盒要自己点开，卡包可以直接拖到桌上撕。",
    en: "What you buy sits on the counter on the right: Mystery Boxes need to be opened by you, and packs can be dragged straight onto the desk to tear open.",
  },
  "tutorial.hint.mail.1": {
    zh: "这是邮件。左边一叠是收到的信，点一封在右边摊开读。",
    en: "This is the Mail. The stack on the left is the letters you've received; click one to spread it open on the right.",
  },
  "tutorial.hint.mail.2": {
    zh: "带附件的信要一封一封拆开收下，东西会飞进背包。",
    en: "Letters with attachments have to be opened one at a time to collect them — the items fly into your Backpack.",
  },

  // ───── 12. 面板提示气泡 ─────
  "tutorial.panelHint.aria": { zh: "{name}：{line}{tail}", en: "{name}: {line}{tail}" },
  "tutorial.panelHint.tailClose": { zh: "（点一下收起）", en: " (click to dismiss)" },
  "tutorial.panelHint.tailNext": { zh: "（点一下继续）", en: " (click to continue)" },
  "tutorial.panelHint.close": { zh: "点一下收起", en: "Click to dismiss" },
  "tutorial.panelHint.next": { zh: "点一下继续", en: "Click to continue" },

  // ───── 13. 桌面物件与功能的锁提示 ─────
  // 桌上物件封条上的短字
  "tutorial.lock.badge.account": { zh: "绑定 osu! 解锁", en: "Link osu! to unlock" },
  "tutorial.lock.badge.tutorial": { zh: "完成教程解锁", en: "Finish tutorial to unlock" },
  "tutorial.lock.badge.level": { zh: "Lv.{level} 解锁", en: "Unlocks at Lv.{level}" },
  // 点开锁住的物件时的一句话
  "tutorial.lock.hint.account": {
    zh: "绑定 osu! 账号后才能使用，游客和邮箱号只能看",
    en: "Link an osu! account to use this. Guests and email accounts can only browse.",
  },
  "tutorial.lock.hint.tutorialLevel": {
    zh: "需要 Lv.{level} + 完成新手教程",
    en: "Needs Lv.{level} and the tutorial",
  },
  "tutorial.lock.hint.tutorial": { zh: "先完成新手教程解锁", en: "Finish the tutorial first to unlock this" },
  "tutorial.lock.hint.levelGap": {
    zh: "需要 Lv.{level} 解锁，还差 {gap} 级",
    en: "Unlocks at Lv.{level}, {gap} more to go",
  },
  "tutorial.lock.hint.level": { zh: "需要 Lv.{level} 解锁", en: "Unlocks at Lv.{level}" },
  // 导航项角标
  "tutorial.lock.tag.account": { zh: "未绑定", en: "Not linked" },
  "tutorial.lock.tag.tutorial": { zh: "未解锁", en: "Locked" },
  // 功能名（与 content/unlocks.json 的 name 一致；zh 要和那份保持同步）
  "tutorial.feature.account": { zh: "账号", en: "Account" },
  "tutorial.feature.about": { zh: "关于", en: "About" },
  "tutorial.feature.packs": { zh: "开包", en: "Packs" },
  "tutorial.feature.album": { zh: "卡册", en: "Album" },
  "tutorial.feature.deck": { zh: "卡组", en: "Deck" },
  "tutorial.feature.battle": { zh: "战斗", en: "Battle" },
  "tutorial.feature.backpack": { zh: "背包", en: "Backpack" },
  "tutorial.feature.codex": { zh: "图鉴", en: "Codex" },
  "tutorial.feature.invite": { zh: "邀请函", en: "Invitation" },
  "tutorial.feature.button": { zh: "发牌按钮", en: "Deal button" },
  "tutorial.feature.quests": { zh: "任务与签到", en: "Quests & check-in" },
  "tutorial.feature.market": { zh: "市场", en: "Market" },
  "tutorial.feature.chat": { zh: "聊天", en: "Chat" },
  "tutorial.feature.dismantle": { zh: "分解", en: "Dismantle" },
  "tutorial.feature.mainline": { zh: "主线远征", en: "Main expedition" },
  "tutorial.feature.fuse": { zh: "融合", en: "Fuse" },
  "tutorial.feature.npcRecycle": { zh: "NPC 回收", en: "Recycle" },
  "tutorial.feature.difficulty": { zh: "远征难度档位", en: "Expedition difficulty" },
  "tutorial.feature.foil": { zh: "镀闪", en: "Foil" },
  "tutorial.feature.season": { zh: "赛季远征", en: "Season expedition" },

  // ───── 14. 解锁通知条 ─────
  "tutorial.toast.brief": {
    zh: "新手引导完成，新功能都已解锁",
    en: "Tutorial complete, new features unlocked",
  },
  "tutorial.toast.labelGraduate": {
    zh: "新手引导完成 · 功能解锁",
    en: "Tutorial complete · Features unlocked",
  },
  "tutorial.toast.labelLink": {
    zh: "已绑定 osu! · 功能解锁",
    en: "osu! linked · Features unlocked",
  },
  "tutorial.toast.separator": { zh: "、", en: ", " },
  "tutorial.toast.more": { zh: "{shown} 等 {total} 项", en: "{shown} and more ({total} in all)" },
} satisfies SectionDict

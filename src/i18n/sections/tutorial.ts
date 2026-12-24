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

  "tutorial.ui.you": { zh: "你", en: "you" },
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
  "tutorial.ui.yes": { zh: "是", en: "Yes" },
  "tutorial.ui.no": { zh: "否", en: "No" },
  "tutorial.ui.pressNext": { zh: "点「继续」翻页", en: "Click “Next” to continue" },
  "tutorial.ui.targetMissing": { zh: "没找到目标", en: "Can't find the target" },
  "tutorial.ui.backToStep": { zh: "回到当前步骤", en: "Back to this step" },
  "tutorial.ui.closePanelFirst": { zh: "先关上这个面板", en: "Close this panel first" },
  "tutorial.ui.goToDeskBody": {
    zh: "当前教程步骤需要在「{pink:拟物桌面}」中完成，请先点击上方发光的「{pink:拟物桌面}」回到桌面继续。",
    en: "This tutorial step takes place in the {pink:Desk view}. Click the glowing “{pink:Desk}” button at the top to return and continue.",
  },
  "tutorial.ui.goToDeskFirst": {
    zh: "点击上方发光的「拟物桌面」继续",
    en: "Click the glowing “Desk” button above to continue",
  },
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
    zh: "嗨，{username}，欢迎来到 {pink:Choke!}。",
    en: "Hey {username}, welcome to {pink:Choke!}.",
  },
  "tutorial.welcome.2": {
    zh: "这是一款基于 {pink:osu!} 的二次同人网页游戏，你可以在这里抽取不同的 osu! 玩家卡牌，搭配队伍、攻克难关。",
    en: "This is an {pink:osu!}-inspired web game where you can pull cards of all kinds of osu! players and build squads with them to clear stages.",
  },
  "tutorial.welcome.3": {
    zh: "接下来我会用简短的引导，带你熟悉游戏的基本操作。",
    en: "Next, I'll walk you through a quick guide on the basics.",
  },
  "tutorial.welcome.4": {
    zh: "第一步，先打开桌面上的这封{pink:邀请函}吧，它好像有话要对你说。",
    en: "First things first — open that {pink:invitation letter} on the desk. Looks like it has something to say.",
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
    zh: "新手礼包已领取",
    en: "Starter gift claimed",
  },
  "tutorial.invite.deliveredBody": {
    zh: "{username} 领取了新手礼包。总之，先打开看看里面都有些什么吧。",
    en: "{username} claimed the starter gift. Anyway, let's open it up and see what's inside.",
  },
  "tutorial.invite.closeToDeal": {
    zh: "合上信函",
    en: "Close letter",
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
    zh: "{username}，欢迎入座",
    en: "{username}, welcome to the table",
  },
  "tutorial.invite.story": {
    zh: "凌晨两点半，机箱风扇在桌底下嗡嗡转着。\n\n{username} 已经在这张图上耗了快一个小时。\n\n全长四分钟的图，前面三分钟的手感好得出奇——长串没飘，大跳没歪，连平时最容易乱的那段切分都严丝合缝地踩在了点上。\n角落里的连击数一路往上爬，{username} 甚至不敢吞口水，盯着屏幕，只听见自己心跳的声音越来越快。\n\n然后是最后一小段，{username} 以前练习的时候也从来没在这里断过，平时闭着眼都能划过去。\n偏偏就是那一瞬，小臂像被人轻轻拽了一把，光标多甩出去半个身位。\n\n短促的断连声一响，左下角的数字应声飞速减少，你也知道那代表着什么。\n\n音乐还在自顾自地收尾。屏幕暗了一半，耳机里突然静得有点发闷。你把手从键盘上移开，没砸桌子，也没急着去点重开，只是盯着那个孤零零的红色叉号发了会儿呆。\n\n可是你的心还在砰砰直跳，提醒着这刚刚发生的一切就是真的。\n\n“差点。”\n\n你不知道这声是在脑子里响的，还是有人接了一句。然后你条件反射的再次看向屏幕，才发现不知道什么时候切出了游戏，窗口里正停着眼前这张邀请函。\n\n你一时想不起是在哪儿看到这个网站的。大概是刚才等加载时，在某个帖子底下或是群聊记录里随手点开的——第一眼，你只当它又是个新的社区项目，只是点开当做碎片时间的调剂罢了。\n\n屋里很安静，只有机箱风扇在呜呜的转。耳机里已经彻底没声了，心跳也慢慢缓了下来。\n\n你晃了晃发酸的手腕，心想：反正今晚这手感是废了，直接睡又不甘心。\n\n……点进去看看，应该也亏不了什么吧。哦吼，还送新手大礼包呢，这下面就有一个大按钮，领了试试看吧。",
    en: "2:30 AM. The PC fans are humming quietly under the desk.\n\n{username} has been grinding this map for almost an hour.\n\nFour minutes long, and the first three minutes felt unreal — streams locked in, jumps crisp, even that awkward rhythm section you usually mess up hit dead-on.\nThe combo counter kept climbing in the corner. {username} barely dared to swallow, eyes glued to the screen, heartbeat growing louder by the second.\n\nThen came the final pattern — a part {username} had never missed in practice, something you could clear with your eyes closed.\nAnd right at that moment, your forearm twitched as if someone tugged it, and the cursor drifted half a circle too wide.\n\nOne sharp combobreak sound, and the number in the bottom-left plummeted. You know what that means.\n\nThe song trailed off on its own. The screen dimmed halfway, the headphones fell strangely quiet. You took your hands off the keyboard — didn't slam the desk, didn't mash retry — just stared at that lonely red cross.\n\nStill, your heart kept pounding, reminding you it had really happened.\n\n“So close.”\n\nYou couldn't tell if that voice was in your head or someone answering back. When you looked up again out of habit, the game had somehow alt-tabbed out, leaving this invitation sitting right in front of you.\n\nYou couldn't quite remember where you found the link — maybe under some post or in a chat log while waiting for a map to load. At first glance it just looked like another community project to kill time.\n\nThe room was still, save for the soft whirr of the fans. Your headphones were silent, and your pulse slowly settled.\n\nYou rolled your sore wrist and thought: well, tonight's aim is cooked anyway, and going straight to bed feels too bitter.\n\n…Might as well take a look. Oh, and there's a starter gift too — there's a big button right below. Go ahead and claim it.",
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
    zh: "看完了？那我们继续吧。虽然我看不到信里写了什么，但想来应该已经让你提起点兴趣了。",
    en: "Finished reading? Let's keep going. I can't peek at what's written inside, but I'm guessing it caught your interest.",
  },
  "tutorial.gachaEntry.2": {
    zh: "你手头有不少卡包，那就先开包看看手气吧。在「拟物桌面」中，抽卡的方式{gold:有两种}：一种是按下桌上那个{atk:红色大按钮}，卡包会从窗口上方发到桌面，点开即可；另一种是去{cyan:背包界面}直接开启。",
    en: "Since you've got plenty of packs, let's see what you pull. In the Desk view there are {gold:two ways} to open packs: press that {atk:big red button} on the desk to deal packs onto the table, or open them straight from your {cyan:Backpack}.",
  },
  "tutorial.gachaEntry.3": {
    zh: "我知道，这按钮对不少人来说都很眼熟——平时在群里只要有人甩出一张成绩图、顺带自谦一句“哎呀我好菜”，底下总会齐刷刷冒出一排这玩意。",
    en: "I know — that button looks awfully familiar. In Discord servers, whenever someone drops a scorepost with a humble “man I'm so washed”, a whole row of Discord bot replies with this exact thing pops up right underneath.",
  },
  "tutorial.gachaEntry.4": {
    zh: "不过在这里它没那么大杀伤力，至少不会把你挂在群里公开处刑。按一下试试看吧。",
    en: "Here though, it's harmless — at least it won't publicly roast you in chat. Go ahead and press it.",
  },

  // ───── 4. Step 3 · gacha-open 撕开第一包 ─────
  "tutorial.gachaOpen.1": {
    zh: "{pink:卡包}飞到桌面上了！点击卡包就可以拆开。如果担心手气不好，先去洗个手再回来也行。",
    en: "The {pink:pack} flew right onto the desk! Click it to tear it open. If you're worried about your luck, maybe go wash your hands first.",
  },

  // ───── 5. Step 4 · album 翻开卡册 ─────
  "tutorial.album.1": {
    zh: "接下来看看「{pink:卡册}」。卡册囊括了配队以外所有针对单张卡牌的操作，也兼作你的卡面收藏展示柜。",
    en: "Now let's take a look at the “{pink:Album}”. It holds everything you can do to a single card outside of building a squad, plus your collection showcase.",
  },
  "tutorial.album.2": {
    zh: "目前游戏还处于内测阶段，拟物桌面的卡册交互仍在打磨中，如有不便还请见谅。我们当前的主力优化集中在{pink:扁平界面}，日常操作也推荐优先切换过去使用。",
    en: "Since we're still in beta, the desk Album still needs plenty of polish — bear with us while we improve it. Most of our focus right now is on the {pink:Flat view}, so feel free to use it for most day-to-day actions.",
  },
  "tutorial.album.3": {
    zh: "和传统 gacha 游戏不同，本作省去了{gold:体力与材料}卡点，侧重玩法与机制多样性，试错成本很低。哪怕是稀有度不高的卡，也能练成中坚战力——谁会拒绝把朋友做成自己的主力呢？",
    en: "Unlike typical gacha games, there's no {gold:stamina or material gating} here — the focus is on variety and low-cost experimentation. Even lower-rarity cards can be trained into core fighters. Who wouldn't want to turn their friends into their ace squad?",
  },

  // ───── 6. Step 5 · album-detail 打开卡牌详情 ─────
  "tutorial.albumDetail.1": {
    zh: "点一下发光的那张卡，打开「{pink:卡面详情}」，我们来看看卡面怎么养成。",
    en: "Click the glowing card to open its {pink:Card Details}, and let's walk through how card training works.",
  },
  "tutorial.albumDetail.2": {
    zh: "如果你更习惯宽敞点的排版，也可以点右上角的「{cyan:完整详情 / 养成}」跳到{pink:扁平界面}看完整信息。不过这里就先用当前界面来讲吧。",
    en: "If you'd like a roomier layout, you can always open “{cyan:Full details / Train}” in the top-right for the {pink:Flat view} page. We'll stick with this view for now though.",
  },

  // ───── 7. Step 6 · card-train 职业、经验与洗技能 ─────
  // 备用台词：卡牌详情没开着时（刷新或被关掉），先引导玩家点回详情
  "tutorial.cardTrain.closed.1": {
    zh: "先打开卡册并点开一张卡牌的详情，我们再接着看卡面养成。",
    en: "Open the Album and click into a card's details first, then we'll carry on with card training.",
  },
  "tutorial.cardTrain.1": {
    zh: "下面我们一项一项过一遍——内容稍微有点长，但因为游戏内还没做 wiki 界面，先忍耐一下吧。",
    en: "We'll go through these one by one — it's a bit wordy, I know, but since there's no in-game wiki yet… bear with me!",
  },
  "tutorial.cardTrain.2": {
    zh: "最上方显示的是这张卡对应的 osu! 玩家名、{gold:卡片品质}和{cyan:主要职业}。",
    en: "First up at the top: the osu! player's name, the card's {gold:rarity}, and its {cyan:main job}.",
  },
  "tutorial.cardTrain.3": {
    zh: "卡片共有 {gold:7 种品质}：{rc:普通}、{ru:罕见}、{rr:稀有}、{re:史诗}、{rl:传说}、{rm:神话}、{rp:棱彩}。品质越高基础面板越好，更重要的是高稀有度拥有专属的{pink:强力技能池}，不少关键技能只会出现在高阶卡的池子里。",
    en: "There are {gold:7 rarities}: {rc:Common}, {ru:Uncommon}, {rr:Rare}, {re:Epic}, {rl:Legendary}, {rm:Mythic}, and {rp:Prismatic}. Higher rarity boosts base stats, and more importantly unlocks {pink:stronger skill pools} that only appear in higher-tier cards.",
  },
  "tutorial.cardTrain.4": {
    zh: "低稀有度卡牌升满级所需的{cyan:经验}比高稀有度少得多，资源紧缺时拉一张{rc:普通}卡过渡很划算。另外在「{pink:远征}」里，不花{gold:远征点数}默认只能带{rc:普通}～{re:史诗}上阵；部分特殊关卡也会有额外的稀有度限制。",
    en: "Lower-rarity cards need far less {cyan:EXP} to max out, making them great budget picks when resources are tight. By the way, in {pink:Expeditions}, you can only deploy {rc:Common} through {re:Epic} cards without spending {gold:Expedition Points}, and some stages set their own rarity limits.",
  },
  "tutorial.cardTrain.5": {
    zh: "{cyan:分解卡片}会固定返还 {gold:4 个}同品质{cyan:碎片}。碎片可以用来{pink:洗技能}、按 {gold:24:1} 升{cyan:命座}，也能直接喂卡涨{cyan:经验}。跨品质喂碎片会有{gold:品质差倍率}：高阶碎片喂低阶卡经验更多，反之则更少。",
    en: "{cyan:Dismantling} a card always grants {gold:4 Shards} of the same rarity. Shards can be used to {pink:reroll skills}, raise {cyan:Constellations} ({gold:24:1}), or feed directly as {cyan:EXP} — feeding across rarities applies a {gold:rarity multiplier}, so higher-tier shards give extra EXP to lower-tier cards and vice versa.",
  },
  "tutorial.cardTrain.6": {
    zh: "如果低阶碎片攒得太多，还可以加点{gold:金币}去商店换高一档的{cyan:碎片盲盒}。",
    en: "Also, if you end up with extra low-tier shards, you can spend a few {gold:coins} in the Shop to trade them for higher-tier {cyan:shard mystery boxes}.",
  },
  "tutorial.cardTrain.7": {
    zh: "再看职业系统：游戏共有 {gold:4 大职业}（坦克、战士、法师、辅助）和一共 {gold:14 个}{cyan:子职业}，决定 {hp:HP} / {atk:ATK} / {def:DEF} / {int:INT} 的分配权重——比如狂战士偏{atk:极致物攻}，圣骑士会{def:兼顾防御}。花{gold:金币}解锁子职业后，就能在养成界面{pink:随时免费切换}。",
    en: "There are {gold:4 main jobs} (Tank, Warrior, Mage, Support) split into {gold:14} {cyan:sub-jobs} in total, each shifting {hp:HP} / {atk:ATK} / {def:DEF} / {int:INT} weights — for instance, Berserker goes {atk:all-in on ATK} while Paladin {def:balances in DEF}. Unlocking a sub-job costs {gold:coins}, and once unlocked you can {pink:switch freely anytime}.",
  },
  "tutorial.cardTrain.8": {
    zh: "合适的子职业配上对路的技能往往事半功倍，等以后实战里多试试不同组合就摸透了（毕竟 wiki 还没做完）。",
    en: "Pairing the right sub-job with the right skills goes a long way — experiment with different kits as you tackle harder stages since the wiki isn't ready yet.",
  },
  "tutorial.cardTrain.9": {
    zh: "接着是「{cyan:原生特质}」，抽卡时随机获得 1 个且{warn:先天锁定、无法重洗}。如果你认领了自己的本体卡并设置特质，就会覆盖原本卡池里的初始特质；特质池后续也可能会继续扩充。",
    en: "Next is the card's {cyan:Trait} — rolled randomly when pulled and {warn:locked permanently (cannot be rerolled)}. If you claim your own Hero card and pick a trait, it overrides your initial pool trait. The trait pool may grow or change in future updates.",
  },
  "tutorial.cardTrain.10": {
    zh: "下面的是「{bp:个体值}」，同样是抽卡时自带的先天浮动，{warn:无法洗练}。前期不必强求，以后抽到同名卡时挑数值更高的留着即可。",
    en: "Below that is {bp:IV} — an innate stat roll fixed on pull that {warn:can't be rerolled}. Don't stress over it early on; if you pull duplicates, just keep the higher roll.",
  },
  "tutorial.cardTrain.11": {
    zh: "至于{cyan:命中}、{cyan:暴击率}与{cyan:暴击伤害}，由于内测暂未开放 {gold:MOD 系统}，目前基本保持在基准值（只有极少数被动技能会微调），后续更新会再补全。",
    en: "As for {cyan:Hit}, {cyan:Crit}, and {cyan:Crit DMG}: since the {gold:MOD system} isn't enabled in beta yet, these stay at baseline values (aside from a tiny handful of passives). Stay tuned for future updates!",
  },
  "tutorial.cardTrain.12": {
    zh: "基础升级方面：{gold:Lv.1 → 40} 只吃经验不花金币，{gold:40 / 50 / 60 / 70 级}突破时才收{gold:金币}。金币不够时多余经验会暂存在卡上不会丢失；不过满级卡带进「{pink:远征}」时，战斗直接分给该卡的途中经验会{warn:溢出作废}。",
    en: "For leveling: {gold:Lv.1 → 40} costs only EXP with zero coins, while breakthroughs at {gold:Lv.40 / 50 / 60 / 70} cost {gold:coins}. If you're short on coins, extra EXP stays stored on the card. Just note that once a card is max level, direct mid-battle EXP from {pink:Expeditions} {warn:overflows and is wasted}.",
  },
  "tutorial.cardTrain.13": {
    zh: "「{pink:镀闪}」消耗分解闪卡得到的{gold:闪卡精华}，{cyan:只影响外观特效}，不加任何数值。喜欢亮晶晶的卡面可以试试。（公测后规则可能会微调）",
    en: "As for {pink:Foil}: {gold:Foil Essence} comes from dismantling foil cards and is {cyan:purely cosmetic} — no stat bonus. If you like shiny cards, give it a try! (Subject to tweaks after beta.)",
  },
  "tutorial.cardTrain.14": {
    zh: "「{cyan:命座}」在本作里做了简化，收益纯粹就是{gold:面板数值加成}。升命有两种方式：喂 {gold:1 张同名卡} +1，或者喂 {gold:24 个同品质碎片} +1（{gold:6:1} 拆解比例）。",
    en: "Next, {cyan:Constellations}: we kept this simple — it's purely a {gold:stat multiplier}. Raise it either by feeding {gold:1 duplicate card} (+1) or {gold:24 same-rarity shards} (+1), a {gold:6:1} dismantle ratio.",
  },
  "tutorial.cardTrain.15": {
    zh: "满命加成按品质分档，从{rc:普通}的 {gold:+60%} 到{rp:棱彩}的 {gold:+96%} 不等。",
    en: "Max-constellation bonuses scale by rarity, ranging from {gold:+60%} at {rc:Common} up to {gold:+96%} at {rp:Prismatic}.",
  },
  "tutorial.cardTrain.16": {
    zh: "最后是「{pink:技能}」。{rc:普通}～{rl:传说}有 {gold:2 个技能槽}，{rm:神话}～{rp:棱彩}有 {gold:3 个技能槽}。技能分{cyan:主动}和{cyan:被动}，按职业与品质池随机抽取，单张卡不会抽到两个一模一样的技能。",
    en: "Finally, {pink:Skills}: {rc:Common} through {rl:Legendary} cards have {gold:2 skill slots}, while {rm:Mythic} and {rp:Prismatic} have {gold:3}. Skills are split into {cyan:active} and {cyan:passive}, drawn from the card's job and rarity pool with no duplicates on the same card.",
  },
  "tutorial.cardTrain.17": {
    zh: "不顺手的技能可以花同品质{cyan:碎片}和{gold:金币}重洗；为了防止太非，每随机洗 {gold:1 次}后，{pink:下一次}就可以直接从技能池里{pink:自选技能}，按队伍需要挑就行。",
    en: "Rerolling a skill costs same-rarity {cyan:shards} and {gold:coins}. To protect against bad luck, after {gold:1 random reroll} the {pink:next one} lets you {pink:pick your exact skill} from the pool — tailor it to what your squad needs.",
  },
  "tutorial.cardTrain.18": {
    zh: "如果对养成系统还有疑问的话，要再来一遍吗？",
    en: "If you still have any questions about the training system, would you like to go through it one more time?",
  },

  // ───── 8. Step 7 · expedition-entry 远征入口与出征准备 ─────
  "tutorial.expeditionEntry.1": {
    zh: "养成系统可算是讲完了。",
    en: "Phew — that covers the whole card training system.",
  },
  "tutorial.expeditionEntry.2": {
    zh: "接下来将进入主玩法「{pink:远征}」的教学。由于目前拟物界面尚未打磨完毕，交互相对没那么顺手，这里推荐点击右上角的「{pink:扁平界面}」继续引导。",
    en: "Next up is the main {pink:Expedition} tutorial. Since the Desk view is still being polished and feels a bit clunky right now, we recommend clicking “{pink:Flat view}” in the top-right to continue.",
  },
  "tutorial.expeditionEntry.3": {
    zh: "当然，你也可以直接点击桌面上的「{cyan:远征}」模块出发。不过拟物界面并没有做后续远征引导，还是建议你前往{pink:扁平界面}进行游戏中的大多数操作。",
    en: "Of course, you can also head out straight from the {cyan:Expedition} mat on the desk. Still, the Desk view doesn't have the follow-up expedition guide yet, so {pink:Flat view} is strongly recommended for most gameplay.",
  },
  "tutorial.expeditionEntry.4": {
    zh: "在进行{pink:远征}之前，强烈推荐先把手头的{gold:新手卡包}抽完——在这些卡牌的帮助下，你应该就能顺利通关{pink:序章}。",
    en: "Before setting out on an {pink:Expedition}, we strongly recommend opening all of your {gold:Starter Packs} first — with those cards, clearing the {pink:Prologue} should be a breeze.",
  },
  "tutorial.expeditionEntry.5": {
    zh: "准备好了，就去{pink:扁平界面}的出征准备界面吧，在那里我们就可以进行下一步的引导了。",
    en: "Once you're ready, head to the Expedition Prep page in {pink:Flat view} so we can continue the next part of the guide.",
  },

  // ───── 9. Step 8 · prologue 序章配队与战斗（等外部流程，顶部小条）─────
  "tutorial.prologue.1": {
    zh: "在{pink:扁平模式}下点击「{pink:远征出击}」，之后选择「{pink:序章}」，再点「{pink:出征准备}」。如果你还有没抽完的{gold:新手卡包}，推荐先全部抽完再来远征。扁平界面的悬浮球是可以点击打开的，也可以拖动，可以帮助你快捷的前往不同的界面。",
    en: "In {pink:Flat view}, click “{pink:Expedition}”, choose the “{pink:Prologue}”, and open “{pink:Prepare}”. If you still have unopened {gold:Starter Packs}, we recommend opening them all first. The floating orb in Flat view can be clicked to open or dragged around to jump quickly between different screens.",
  },
  "tutorial.prologue.2": {
    zh: "序章的战斗顶部会常驻战术提示。打完「序章 · 鼠标萌新与神秘 MP 房」回到桌面，教程就会自动继续。",
    en: "The Prologue keeps a tactics tip pinned at the top of each fight. Clear “Prologue — Mouse Newbie and the Mystery MP Room”, come back to the desk, and the tutorial carries on by itself.",
  },
  "tutorial.prep.1": {
    zh: "准备好了的话，我们来看看{pink:出征准备}这一页怎么配队。",
    en: "Ready? Let's walk through the {pink:Expedition Prep} screen.",
  },
  "tutorial.prep.2": {
    zh: "首先看右上角这块关卡信息：这里标明了本关的{gold:战斗场数}、{gold:编队规模}（携带上限与首发槽），以及推荐的{cyan:有利属性}和{gold:掉落奖励}。",
    en: "First, check the stage card on the top right: it shows the number of {gold:battles}, {gold:team size} (total cap & starter slots), {cyan:favorable elements}, and {gold:rewards}.",
  },
  "tutorial.prep.3": {
    zh: "下面的滑块用来配置本次远征的{gold:上场槽数}、{gold:AP 上限}，以及开放的{pink:稀有度权限}。",
    en: "The sliders below configure your {gold:starter slots}, {gold:AP cap}, and {pink:rarity limit} for this run.",
  },
  "tutorial.prep.4": {
    zh: "{gold:AP 上限}会在后面的战斗引导里详细讲；你可以先把它理解成「{cyan:行动点数}」，决定单回合能打出多少费用的技能。",
    en: "We'll cover the {gold:AP cap} in detail during battle—for now, think of it as your {cyan:action points}, limiting the total skill cost you can spend per turn.",
  },
  "tutorial.prep.5": {
    zh: "{pink:稀有度权限}方面，不花点数最高可带{re:史诗}品质的卡，再往上需要按顺序解锁。不过{gold:本体卡}是个例外——不管什么稀有度都能直接上场，且不消耗点数。",
    en: "For the {pink:rarity limit}, up to {re:Epic} is free, and higher tiers unlock in order. Your {gold:Body Card} is the exception—it can always deploy regardless of rarity at no point cost.",
  },
  "tutorial.prep.6": {
    zh: "想带更高稀有度、或开更多上场槽和 AP 上限，都需要消耗「{gold:远征点数}」；远征点数会随着{cyan:账号等级}提升逐步增加。",
    en: "Unlocking higher rarities, extra slots, or a higher AP cap costs {gold:Expedition Points}, which increase as your {cyan:account level} rises.",
  },
  "tutorial.prep.7": {
    zh: "不过部分关卡会限制上场人数上限，比如{pink:序章}最多只允许上阵 {gold:4 张}首发卡。",
    en: "Some stages cap your starter count—for example, the {pink:Prologue} allows at most {gold:4} starters.",
  },
  "tutorial.prep.8": {
    zh: "再往下是{cyan:队伍实时数据}，会实时汇总主力与替补的面板和职能覆盖。内测期间这部分排版可能还会继续优化，方便更直观地看懂数值。",
    en: "Below that are your {cyan:live team stats}, summarizing main + bench stats and role coverage. This layout may keep evolving during beta for clarity.",
  },
  "tutorial.prep.9": {
    zh: "接着看上方的「{pink:首发位}」和「{cyan:替补位}」：{pink:首发位}进战就会直接上场放技能；{cyan:替补位}则能在远征途中随时轮换——不光战斗里能换，战局外也可以调整。",
    en: "Now look at the {pink:Starter} and {cyan:Bench} slots: {pink:starters} enter battle right away, while {cyan:bench} cards can swap in both mid-battle and between nodes.",
  },
  "tutorial.prep.10": {
    zh: "替补位同样会为全队提供属性加成，而且首发（×5）与替补（×1）的权重差异也大有文章可做，配队时可以多试试不同组合。",
    en: "Bench cards also contribute stats to the team—and the weight difference between starters (×5) and bench (×1) leaves plenty of room to experiment.",
  },
  "tutorial.prep.11": {
    zh: "点击或拖拽下方卡册里的卡就能放入槽位，槽位之间也能拖拽或点击互换顺序。正在{atk:市场挂单}或{atk:其他远征出征中}的卡会标红锁定，无法选用。",
    en: "Click or drag cards from the pool below into slots, and drag or click slots to reorder them. Cards {atk:listed on the market} or {atk:busy in another expedition} are marked red and locked.",
  },
  "tutorial.prep.12": {
    zh: "卡册上方支持搜索、按职业/属性/稀有度筛选与排序；鼠标悬停在卡面上还能直接看技能说明和「{cyan:详情}」入口。",
    en: "Above the pool you can search, filter by class/element/rarity, and sort; hover any card to preview its skills and open its {cyan:Details}.",
  },
  "tutorial.prep.13": {
    zh: "如果一时拿不准怎么配，可以直接用右下角的「{pink:一键配队}」：\n• {pink:一键配队}：按当前筛选结果自动搭配平衡阵容\n• {gold:自动选最强}：按战力（BP）从高到低直接填满\n• {cyan:套用主卡组}：导入预设主卡组（自动跳过不可用卡）\n• 清空：清空当前已选阵容",
    en: "Not sure what to pick? Use {pink:Auto lineup} at the bottom right:\n• {pink:Auto lineup}: builds a balanced squad from the current pool\n• {gold:Pick strongest}: fills with your highest BP cards\n• {cyan:Apply main deck}: imports your preset main deck (skipping unavailable cards)\n• Clear: empties all slots",
  },
  "tutorial.prep.14": {
    zh: "配好队伍后，右侧会实时显示队伍数值与{gold:阵容体检}提醒，帮你检查属性覆盖和职能是否齐备。",
    en: "Once your squad is set, the right panel updates live stats and {gold:team checkup} reminders for element and role coverage.",
  },
  "tutorial.prep.15": {
    zh: "确认没问题后，点右下角的「{pink:开始出征}」就可以出发了！",
    en: "When everything looks good, click {pink:Start expedition} at the bottom right to head out!",
  },
  "tutorial.prep.done": {
    zh: "如果没什么问题了，就点击「{pink:开始出征}」开始远征吧！",
    en: "If everything looks good, click “{pink:Start expedition}” to begin your expedition!",
  },
  "tutorial.prologue.resume": {
    zh: "你当前有一场正在进行中的{pink:远征}——中途退出也可以随时从这里返回。点击右侧的「{pink:继续远征}」回到地图继续吧！",
    en: "You have an {pink:expedition} in progress—you can exit midway and return here anytime. Click “{pink:Resume expedition}” on the right to jump back in!",
  },

  // ───── 9a. 远征中引导（RunView） ─────
  "tutorial.run.1": {
    zh: "欢迎来到{pink:远征地图}！地图由一个个菱形节点连成，点击前方高亮的可达节点就能查看预览并移动过去。",
    en: "Welcome to the {pink:Expedition Map}! Nodes connect step by step—click an adjacent reachable node to preview it and move forward.",
  },
  "tutorial.run.2": {
    zh: "每次移动或触发事件都会推进{gold:威胁值}。随着威胁等级升高，后续敌人的血量与攻防会变强，但对应的{cyan:掉落倍率}也会提高。",
    en: "Each move or event raises your {gold:Threat}. Higher Threat tiers buff upcoming enemies' HP and stats, while boosting {cyan:loot multipliers} in return.",
  },
  "tutorial.run.3": {
    zh: "地图上除了战斗格，还有{cyan:剧情}、{gold:事件}、{hp:休息}与{pink:宝箱}等节点：剧情与事件会以群聊弹窗呈现并由你做选择，休息能回血，宝箱可直接开出战利品。",
    en: "Beyond combat, you'll find {cyan:Story}, {gold:Event}, {hp:Rest}, and {pink:Chest} nodes: stories and events pop up as group chats with choices, Rest heals your squad, and Chests grant loot directly.",
  },
  "tutorial.run.4": {
    zh: "左下角的「{cyan:出征队伍}」可以随时查看本次携带的主力与替补状态。全队共享同一条血量，进入战斗前会自动同步，战间休息也会回复它。",
    en: "Check your {cyan:Expedition Squad} at the bottom left anytime. Your whole party shares one HP pool that carries across fights and recovers at Rest nodes.",
  },
  "tutorial.run.5": {
    zh: "想调整上场阵容时，可以在进入战斗时的选阵弹窗或战中「{pink:更换人员}」把{cyan:替补位}的卡换上场，灵活应对不同属性的敌人。",
    en: "Need a different lineup? Swap {cyan:bench} cards in via the pre-battle lineup picker or mid-battle “{pink:Swap}” to counter upcoming enemy elements.",
  },
  "tutorial.run.6": {
    zh: "右下角可以回看{cyan:群聊记录}、查看暂存的{gold:战利品}（结算时统一发放），以及追踪本关的{pink:星级目标}。",
    en: "At the bottom right, you can review {cyan:Group Chat} history, inspect pending {gold:Loot} (paid out on settlement), and track {pink:Star Objectives}.",
  },
  "tutorial.run.7": {
    zh: "右上角菜单支持三种离开方式：「{cyan:暂存退出}」保留进度随时回来继续；「{gold:提前结算}」立刻结束并带走已得奖励；「{warn:放弃远征}」则会清空本局战利品。",
    en: "The top-right menu offers three ways out: “{cyan:Save & Quit}” pauses to resume later, “{gold:Early Settle}” ends now and keeps earned loot, and “{warn:Abandon}” forfeits pending rewards.",
  },
  "tutorial.run.8": {
    zh: "好啦，现在点击当前格或前方的发光节点，准备迎接第一场战斗吧！",
    en: "All set—click your current node or an adjacent glowing tile to move forward into your first fight!",
  },

  // ───── 9b. 战斗引导（BattleStage） ─────
  "tutorial.fight.1": {
    zh: "进入战斗！下方中央这一排宝石是你的{gold:AP（行动点数）}，每回合自动补满；释放主动技能与手动防御都会消耗 AP。",
    en: "Battle start! These gems are your {gold:AP (Action Points)}, refilled each turn. Casting active skills and manual defense both spend AP.",
  },
  "tutorial.fight.2": {
    zh: "中间是你的{pink:上场卡牌}。点击任意未行动的卡面或技能条即可释放技能；每张卡每回合只能主动行动一次，被动技能则会自动生效。",
    en: "Here are your {pink:active cards}. Click an unacted card or skill row to cast—each card acts once per turn, while passives trigger automatically.",
  },
  "tutorial.fight.3": {
    zh: "注意敌人血条旁的{cyan:弱点属性}与{gold:弱点护盾}：用克制属性攻击能打出更高伤害并削减护盾；打碎护盾会使敌人陷入易伤或破防，带「？」的隐藏弱点命中后就会揭晓。",
    en: "Watch the enemy's {cyan:Weaknesses} and {gold:Shield}: hitting weaknesses deals bonus damage and chips shield away. Breaking shield exposes the foe, and hidden “?” weaknesses reveal on hit.",
  },
  "tutorial.fight.4": {
    zh: "敌方预告框会显示下回合的行动。带「{atk:!}」的高威胁或{warn:蓄力}招式可以用刺客的打断技或硬控技能打断；标有「难打断」的招式成功率会降低。",
    en: "Enemy intents preview their next moves. High-threat or {warn:charged} moves marked “{atk:!}” can be interrupted by Assassin interrupts or hard CC (moves marked hard-to-interrupt resist more).",
  },
  "tutorial.fight.5": {
    zh: "面对猛攻时，可以花 {gold:1 AP} 点右侧的「{def:防御}」叠加减伤支援（最高 Lv2，队中有{cyan:坦克}在场时可叠到 Lv4，减伤高达 90%）。",
    en: "Expecting heavy damage? Spend {gold:1 AP} on “{def:Defend}” on the right to stack damage reduction (up to Lv2, or Lv4 for 90% reduction with a {cyan:Tank} on field).",
  },
  "tutorial.fight.6": {
    zh: "左侧的「{cyan:更换人员}」能把替补席的卡牌换上场。如果场上有人被打成 {warn:DOWN}，用替补换下还能顺便救场，且不受本回合已行动限制。",
    en: "Use “{cyan:Swap}” on the left to bring in bench cards. If an active card is {warn:DOWN}, swapping a bench card in rescues that slot even after others have acted.",
  },
  "tutorial.fight.7": {
    zh: "本回合操作完后，点击右下角「{pink:结束回合}」就会进入敌方行动。右上角还可以随时切换经典/新版战斗界面或调节倍速。",
    en: "When you're done for the turn, hit “{pink:End Turn}” to hand over to the enemy. You can also toggle Classic/Modern UI or battle speed from the top bar.",
  },
  "tutorial.fight.8": {
    zh: "战斗胜利会按回合数等条件评定{gold:星级}并累积战利品；万一翻车了也不用慌，可以{cyan:免费重试本战}（不丢远征进度），或选择提前结算。",
    en: "Winning awards {gold:Stars} and loot toward your run. If you wipe, don't panic—you can {cyan:retry the fight for free} without losing run progress, or settle early.",
  },

  // ───── 9c. 远征结算引导（Settlement） ─────
  "tutorial.settle.1": {
    zh: "远征结算！上方展示本次的{gold:结局类型}、累计{pink:星级评价}与最终达到的{cyan:威胁等级}。",
    en: "Expedition settled! At the top you'll see your {gold:run outcome}, total {pink:star rating}, and final {cyan:Threat tier}.",
  },
  "tutorial.settle.2": {
    zh: "下方是本次收获的{gold:全部奖励}：包括通关经验、金币、碎片与卡包。首次通关关卡还会额外发放{pink:首通奖励}（若超出直发上限会通过邮件寄出）。",
    en: "Below are all your {gold:rewards}—EXP, coins, shards, and packs. First-time clears also grant {pink:first-clear bonuses} (overflow items arrive via mail).",
  },
  "tutorial.settle.3": {
    zh: "携带出征的卡牌也会在结算时分到{cyan:卡牌经验}。最后点击下方「{pink:返回远征大厅}」吧！",
    en: "Deployed cards also receive {cyan:card EXP} at settlement. Click “{pink:Back to Lobby}” below to wrap up!",
  },
  "tutorial.settle.done": {
    zh: "点击下方的「{pink:返回远征大厅}」，看看接下来解锁了哪些新功能吧！",
    en: "Click “{pink:Back to Lobby}” below to see what new features you've unlocked!",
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

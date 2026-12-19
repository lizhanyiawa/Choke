// 测试专用地图 / 剧情 / 事件 / 掉落表 Fixture，避免污染生产 content/ 目录。
import fs from "node:fs"
import path from "node:path"
import { parseWorldContent, type MapDef, type MapEvent, type RewardTable, type Story } from "@choke/shared/expedition/content"
import { BATTLE_CONTENT, WORLD_CONTENT } from "../../src/content"

export const TEST_WORLD_FIXTURES: {
  maps: Record<string, MapDef>
  stories: Record<string, Story>
  events: Record<string, MapEvent>
  rewards: Record<string, RewardTable>
} = {
  "maps": {
    "test-trial": {
      "dev": true,
      "kind": "main",
      "order": 90,
      "name": "测试 · 试炼之路",
      "summary": "给开发和测试用的小地图：剧情、分支、普通战、休息、宝箱、BOSS 各一个。",
      "deckSize": 8,
      "start": "n1",
      "rewards": "test-clear",
      "nodes": {
        "n1": {
          "type": "story",
          "story": "test-intro",
          "pos": [
            0,
            0
          ],
          "next": [
            "n2"
          ]
        },
        "n2": {
          "type": "battle",
          "encounter": "ghost",
          "rewards": "test-battle",
          "pos": [
            1,
            0
          ],
          "next": [
            "n3"
          ]
        },
        "n3": {
          "type": "branch",
          "prompt": "前面有两条路",
          "pos": [
            2,
            0
          ],
          "next": [
            "n4a",
            "n4b"
          ]
        },
        "n4a": {
          "type": "rest",
          "title": "篝火",
          "pos": [
            3,
            -1
          ],
          "next": [
            "n5"
          ]
        },
        "n4b": {
          "type": "treasure",
          "rewards": "test-chest",
          "requires": {
            "flag": "took-key"
          },
          "pos": [
            3,
            1
          ],
          "next": [
            "n5"
          ]
        },
        "n5": {
          "type": "boss",
          "encounter": "colossus-metronome",
          "rewards": "test-boss",
          "pos": [
            4,
            0
          ],
          "next": []
        }
      }
    },
    "test-patrol": {
      "dev": true,
      "kind": "weekly",
      "name": "测试 · 巡逻",
      "summary": "测试用的三节点周常图：骨架 + 随机槽位，用来验证体力冻结、退回、槽位展开和换图到期。",
      "deckSize": 7,
      "start": "p1",
      "pools": {
        "patrol-mid": [
          {
            "weight": 2,
            "node": {
              "type": "battle",
              "encounter": "wind-chime",
              "rewards": "test-battle"
            }
          },
          {
            "weight": 2,
            "node": {
              "type": "battle",
              "encounter": "rock-drummer",
              "rewards": "test-battle"
            }
          },
          {
            "weight": 1,
            "node": {
              "type": "rest",
              "title": "路边营火"
            }
          }
        ]
      },
      "nodes": {
        "p1": {
          "type": "battle",
          "encounter": "ghost",
          "rewards": "test-battle",
          "pos": [
            0,
            0
          ],
          "next": [
            "p2"
          ]
        },
        "p2": {
          "type": "slot",
          "pool": "patrol-mid",
          "pos": [
            1,
            0
          ],
          "next": [
            "p3"
          ]
        },
        "p3": {
          "type": "treasure",
          "rewards": "test-chest",
          "pos": [
            2,
            0
          ],
          "next": []
        }
      }
    },
    "test-threat": {
      "dev": true,
      "kind": "main",
      "order": 91,
      "name": "测试 · 威胁之路",
      "summary": "给开发和测试用的小地图：事件格、危险路线分支、休息、Boss；通关目标是「3 档及以上通关」和「得到祝福」。",
      "deckSize": 8,
      "start": "n1",
      "rewards": "test-clear",
      "difficulty": {
        "lootMult": [
          1,
          1.4,
          1.9,
          2.6,
          3.5
        ]
      },
      "objectives": [
        {
          "tierAtLeast": 3,
          "label": "3 档及以上通关"
        },
        {
          "flag": "blessed",
          "label": "得到祭坛的祝福"
        }
      ],
      "nodes": {
        "n1": {
          "type": "battle",
          "encounter": "ghost",
          "rewards": "test-battle",
          "pos": [
            0,
            0
          ],
          "next": [
            "n2"
          ]
        },
        "n2": {
          "type": "event",
          "event": "test-shrine",
          "pos": [
            1,
            0
          ],
          "next": [
            "n3a",
            "n3b"
          ]
        },
        "n3a": {
          "type": "battle",
          "encounter": "ghost",
          "rewards": "test-battle",
          "title": "危险路线",
          "hint": "感觉那边更危险，但掉落更多。",
          "threat": 4,
          "pos": [
            2,
            -1
          ],
          "next": [
            "n4"
          ]
        },
        "n3b": {
          "type": "rest",
          "title": "篝火",
          "hint": "那边看起来更太平。",
          "pos": [
            2,
            1
          ],
          "next": [
            "n4"
          ]
        },
        "n4": {
          "type": "boss",
          "encounter": "colossus-metronome",
          "rewards": "test-boss",
          "pos": [
            3,
            0
          ],
          "next": []
        }
      }
    },
    "test-daily": {
      "dev": true,
      "kind": "daily",
      "name": "测试 · 日常巡演",
      "summary": "测试用的日常随机生成地图：按玩家 + 当天固定种子，4 层含分叉，终点 Boss。",
      "deckSize": 7,
      "rewards": "test-clear",
      "generate": {
        "layers": 8,
        "branchRate": 0.7,
        "weights": {
          "battle": 6,
          "rest": 2,
          "treasure": 2,
          "empty": 12
        },
        "battleRewards": "test-battle",
        "bossRewards": "test-boss",
        "battles": [
          {
            "encounter": "ghost",
            "weight": 3
          },
          {
            "encounter": "wind-chime",
            "weight": 2
          },
          {
            "encounter": "rock-drummer",
            "weight": 2
          }
        ],
        "bosses": [
          {
            "encounter": "colossus-metronome",
            "weight": 1
          }
        ],
        "chests": [
          {
            "rewards": "test-chest",
            "weight": 1
          }
        ]
      }
    }
  },
  "stories": {
    "test-intro": {
      "title": "测试 · 开场",
      "lines": [
        {
          "speaker": "向导",
          "text": "前面的路不太平，带上这把钥匙吧。"
        },
        {
          "choice": [
            {
              "text": "收下钥匙",
              "set": [
                "took-key"
              ]
            },
            {
              "text": "不用了",
              "set": []
            }
          ]
        },
        {
          "text": "你继续向前走去。"
        }
      ]
    }
  },
  "events": {
    "test-shrine": {
      "title": "古老的祭坛",
      "text": "路边立着一座布满裂纹的祭坛，上面刻着看不懂的节拍。",
      "options": [
        {
          "text": "献上鲜血，换取力量（前方变危险，但有赏钱）",
          "threat": 3,
          "reward": {
            "coins": 100
          }
        },
        {
          "text": "安静祈祷（队伍损失一些体力，得到祝福）",
          "hpLossPct": 0.2,
          "set": [
            "blessed"
          ]
        },
        {
          "text": "绕开离去"
        }
      ]
    }
  },
  "rewards": {
    "test-battle": {
      "fixed": {
        "coins": 50,
        "playerExp": 30
      },
      "random": {
        "rolls": 2,
        "entries": [
          {
            "weight": 3,
            "reward": {
              "coins": 10
            }
          },
          {
            "weight": 1
          }
        ]
      },
      "starBonus": {
        "3": {
          "essence": 1
        }
      }
    },
    "test-boss": {
      "fixed": {
        "coins": 200,
        "playerExp": 100
      },
      "starBonus": {
        "3": {
          "essence": 1
        }
      }
    },
    "test-chest": {
      "fixed": {
        "coins": 100,
        "packs": [
          {
            "pool": "normal",
            "count": 1
          }
        ]
      }
    },
    "test-clear": {
      "fixed": {
        "packs": [
          {
            "pool": "golden",
            "count": 1
          }
        ]
      },
      "starBonus": {
        "3": {
          "packs": [
            {
              "pool": "golden",
              "count": 1
            }
          ]
        }
      },
      "firstClear": {
        "coins": 500
      }
    }
  }
} as unknown as {
  maps: Record<string, MapDef>
  stories: Record<string, Story>
  events: Record<string, MapEvent>
  rewards: Record<string, RewardTable>
}

let installed = false

/** 把测试专用地图/剧情/事件/掉落表注入内存中的 WORLD_CONTENT（仅测试进程内生效） */
export function installTestWorldFixtures(): void {
  if (installed) return
  const parsed = parseWorldContent(TEST_WORLD_FIXTURES, BATTLE_CONTENT)
  Object.assign(WORLD_CONTENT.maps, parsed.maps)
  Object.assign(WORLD_CONTENT.stories, parsed.stories)
  Object.assign(WORLD_CONTENT.events, parsed.events)
  Object.assign(WORLD_CONTENT.rewards, parsed.rewards)
  installed = true
}

/** 把测试专用 Fixture 写入临时 content 目录副本（供 test-content-errors 破坏性测试使用） */
export function writeTestWorldFixtures(root: string): void {
  for (const [kind, entries] of Object.entries(TEST_WORLD_FIXTURES)) {
    const dir = path.join(root, kind)
    fs.mkdirSync(dir, { recursive: true })
    for (const [id, value] of Object.entries(entries)) {
      fs.writeFileSync(path.join(dir, id + ".json"), JSON.stringify(value, null, 2))
    }
  }
}

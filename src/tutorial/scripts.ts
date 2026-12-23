import type { MessageKey } from "@/i18n/messages"

import raw from "./script.json"
import {
  TUTORIAL_STEPS,
  type TutorialLine,
  type TutorialPlayableStep,
  type TutorialScript,
  type TutorialTargetByView,
} from "./types"

/** 顺序由共享教程定义决定，台本只负责引导内容和交互。 */
export const TUTORIAL_STEP_ORDER = TUTORIAL_STEPS.filter(
  (step) => step !== "idle" && step !== "done"
)

/** 台本里的一句台词：文字不在 JSON 里，只存词典 key（见 src/i18n/sections/tutorial.ts） */
export interface TutorialLineKey {
  textKey: MessageKey
  mood?: TutorialLine["mood"]
  target?: TutorialLine["target"]
  detailTab?: TutorialLine["detailTab"]
  arrow?: TutorialLine["arrow"]
  repeatPrompt?: TutorialLine["repeatPrompt"]
}

/** 台本原样：和 TutorialScript 同构，只是台词用 textKey 代替 text */
export type TutorialScriptRaw = Omit<TutorialScript, "lines" | "asides" | "detail"> & {
  lines: TutorialLineKey[]
  asides?: { at: number; lines: TutorialLineKey[] }[]
  detail?: { closedTarget: TutorialTargetByView; closedLines: TutorialLineKey[] }
}

const scripts: Record<TutorialPlayableStep, unknown> = raw.scripts
export const TUTORIAL_SCRIPTS = scripts as Record<
  TutorialPlayableStep,
  TutorialScriptRaw
>
export const TUTORIAL_CHARACTER = raw.character as {
  nameKey: MessageKey
  titleKey: MessageKey
}

type Translator = (key: MessageKey, params?: Record<string, string | number>) => string

function localizeLines(
  lines: TutorialLineKey[],
  t: Translator,
  params?: Record<string, string | number>
): TutorialLine[] {
  return lines.map(({ textKey, ...rest }) => ({
    ...rest,
    text: t(textKey, params),
  }))
}

/** 把台本里的 textKey 按当前语言翻成文字，交给界面渲染 */
export function localizeScript(
  script: TutorialScriptRaw,
  t: Translator,
  params?: Record<string, string | number>
): TutorialScript {
  const { lines, asides, detail, ...rest } = script
  return {
    ...rest,
    lines: localizeLines(lines, t, params),
    ...(asides && {
      asides: asides.map((aside) => ({
        ...aside,
        lines: localizeLines(aside.lines, t, params),
      })),
    }),
    ...(detail && {
      detail: {
        ...detail,
        closedLines: localizeLines(detail.closedLines, t, params),
      },
    }),
  }
}

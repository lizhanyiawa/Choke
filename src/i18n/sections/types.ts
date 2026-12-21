/** 一条文案：同一句话的中英文放在一起，改的时候不会漏掉另一种语言 */
export interface MessageEntry {
  zh: string
  en: string
}

/** 一个分区文件导出的词典；用 `satisfies SectionDict` 校验，同时保留字面量 key 供 MessageKey 推导 */
export type SectionDict = Record<string, MessageEntry>

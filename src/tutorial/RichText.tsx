import {
  forwardRef,
  Fragment,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"

import { playSfx } from "@/audio/sfx"

type SemanticTone =
  | "hp"
  | "atk"
  | "def"
  | "int"
  | "bp"
  | "amp"
  | "pink"
  | "cyan"
  | "warn"
  | "rc"
  | "ru"
  | "rr"
  | "re"
  | "rl"
  | "rm"
  | "rp"

type RichToken =
  | { kind: "text"; text: string }
  | { kind: "bold"; text: string }
  | { kind: "italic"; text: string }
  | { kind: "tone"; tone: SemanticTone; text: string }
  | { kind: "icon"; name: string }

const TONE_MAP: Record<string, SemanticTone> = {
  hp: "hp",
  atk: "atk",
  def: "def",
  int: "int",
  bp: "bp",
  amp: "amp",
  gold: "amp",
  pink: "pink",
  cyan: "cyan",
  warn: "warn",
  rc: "rc",
  ru: "ru",
  rr: "rr",
  re: "re",
  rl: "rl",
  rm: "rm",
  rp: "rp",
}

const TOKEN_RE =
  /(\*\*[^*]+\*\*|\*[^*]+\*|\{(?:hp|atk|def|int|bp|amp|gold|pink|cyan|warn|rc|ru|rr|re|rl|rm|rp):[^}]+\}|\{icon:[a-z0-9_-]+\})/gi

export function parseRichText(input: string): RichToken[] {
  const tokens: RichToken[] = []
  let lastIndex = 0
  for (const match of input.matchAll(TOKEN_RE)) {
    const idx = match.index ?? 0
    if (idx > lastIndex) {
      tokens.push({ kind: "text", text: input.slice(lastIndex, idx) })
    }
    const raw = match[0]
    if (raw.startsWith("**") && raw.endsWith("**")) {
      tokens.push({ kind: "bold", text: raw.slice(2, -2) })
    } else if (raw.startsWith("*") && raw.endsWith("*")) {
      tokens.push({ kind: "italic", text: raw.slice(1, -1) })
    } else if (raw.startsWith("{icon:") && raw.endsWith("}")) {
      tokens.push({ kind: "icon", name: raw.slice(6, -1).toLowerCase() })
    } else if (raw.startsWith("{") && raw.endsWith("}")) {
      const colon = raw.indexOf(":")
      const key = raw.slice(1, colon).toLowerCase()
      const tone = TONE_MAP[key]
      const body = raw.slice(colon + 1, -1)
      if (tone) tokens.push({ kind: "tone", tone, text: body })
      else tokens.push({ kind: "text", text: body })
    }
    lastIndex = idx + raw.length
  }
  if (lastIndex < input.length) {
    tokens.push({ kind: "text", text: input.slice(lastIndex) })
  }
  return tokens
}

function tokenLength(token: RichToken): number {
  return token.kind === "icon" ? 1 : token.text.length
}

function InlineIcon({ name }: { name: string }) {
  switch (name) {
    case "hp":
      return (
        <svg viewBox="0 0 16 16" aria-hidden>
          <path
            d="M8 13.7s-5.2-3.2-5.2-6.9A3.1 3.1 0 0 1 8 4.6a3.1 3.1 0 0 1 5.2 2.2c0 3.7-5.2 6.9-5.2 6.9Z"
            fill="currentColor"
          />
        </svg>
      )
    case "atk":
      return (
        <svg viewBox="0 0 16 16" aria-hidden>
          <path
            d="M12.8 2.4 7.6 7.6M10.4 2.4h2.4v2.4M3.5 10.5l2 2M5.2 9l1.8 1.8L4 13.8 2.2 12l3-3Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
    case "def":
      return (
        <svg viewBox="0 0 16 16" aria-hidden>
          <path
            d="M8 2.2 13 4.2v3.6c0 3.1-2.1 5.1-5 6-2.9-.9-5-2.9-5-6V4.2L8 2.2Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      )
    case "int":
      return (
        <svg viewBox="0 0 16 16" aria-hidden>
          <path
            d="m8 1.8 1.5 3.7L13.2 7l-3.7 1.5L8 12.2 6.5 8.5 2.8 7l3.7-1.5L8 1.8Z"
            fill="currentColor"
          />
        </svg>
      )
    case "bp":
      return (
        <svg viewBox="0 0 16 16" aria-hidden>
          <circle
            cx="8"
            cy="8"
            r="5.2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <circle cx="8" cy="8" r="2.1" fill="currentColor" />
        </svg>
      )
    case "amp":
    case "star":
      return (
        <svg viewBox="0 0 16 16" aria-hidden>
          <path
            d="M8 2.2 9.7 5.7l3.8.5-2.8 2.7.7 3.8L8 10.9l-3.4 1.8.7-3.8-2.8-2.7 3.8-.5L8 2.2Z"
            fill="currentColor"
          />
        </svg>
      )
    default:
      return (
        <svg viewBox="0 0 16 16" aria-hidden>
          <rect
            x="2.5"
            y="2.5"
            width="11"
            height="11"
            rx="3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <circle cx="8" cy="8" r="2" fill="currentColor" />
        </svg>
      )
  }
}

function renderTokens(tokens: RichToken[], visibleChars: number): ReactNode[] {
  const out: ReactNode[] = []
  let remaining = visibleChars
  for (let i = 0; i < tokens.length && remaining > 0; i += 1) {
    const token = tokens[i]
    const len = tokenLength(token)
    if (token.kind === "icon") {
      out.push(
        <span
          key={i}
          className={`tut-rt-icon tut-rt-icon--${token.name}`}
          data-icon={token.name}
          aria-hidden
        >
          <InlineIcon name={token.name} />
        </span>
      )
      remaining -= 1
      continue
    }
    const slice = remaining >= len ? token.text : token.text.slice(0, remaining)
    remaining -= slice.length
    if (token.kind === "text") {
      out.push(<Fragment key={i}>{slice}</Fragment>)
    } else if (token.kind === "bold") {
      out.push(<strong key={i}>{slice}</strong>)
    } else if (token.kind === "italic") {
      out.push(<em key={i}>{slice}</em>)
    } else {
      out.push(
        <span key={i} className={`tut-rt tut-rt--${token.tone}`}>
          {slice}
        </span>
      )
    }
  }
  return out
}

export function RichText({ text }: { text: string }) {
  const tokens = useMemo(() => parseRichText(text), [text])
  const total = useMemo(
    () => tokens.reduce((sum, token) => sum + tokenLength(token), 0),
    [tokens]
  )
  return <>{renderTokens(tokens, total)}</>
}

export interface TypedTextHandle {
  reveal: () => void
  isTyping: () => boolean
}

export const RichTypedText = forwardRef<TypedTextHandle, { text: string }>(
  function RichTypedText({ text }, ref) {
    const tokens = useMemo(() => parseRichText(text), [text])
    const total = useMemo(
      () => tokens.reduce((sum, token) => sum + tokenLength(token), 0),
      [tokens]
    )
    const [reduced] = useState(
      () =>
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
    const [count, setCount] = useState(() => (reduced ? total : 0))
    const timer = useRef<number | null>(null)

    useEffect(() => {
      if (reduced || total === 0) return
      let index = 0
      timer.current = window.setInterval(() => {
        index += 1
        setCount(index)
        if (index % 3 === 0) playSfx("tick")
        if (index >= total) {
          if (timer.current) window.clearInterval(timer.current)
          timer.current = null
        }
      }, 24)
      return () => {
        if (timer.current) window.clearInterval(timer.current)
        timer.current = null
      }
    }, [total, reduced])

    const reveal = useCallback(() => {
      if (timer.current) {
        window.clearInterval(timer.current)
        timer.current = null
      }
      setCount(total)
    }, [total])

    useImperativeHandle(
      ref,
      () => ({
        reveal,
        isTyping: () => count < total,
      }),
      [reveal, count, total]
    )

    return (
      <p className="tut-dialog__text" key={text}>
        {renderTokens(tokens, count)}
        {count < total && <span className="tut-dialog__caret" />}
      </p>
    )
  }
)

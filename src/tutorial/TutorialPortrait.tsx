/**
 * 引导角色立绘位。
 *
 * 现在没有正式美术，只渲染一个占位框；有图后把 PORTRAIT_SRC 换成
 * "/tutorial/aquan.webp"（或任意外链）即可，布局不用动。
 * 如需按台词切表情，可以把 src 改成 `portraits[mood]`。
 */
import { useT } from "@/i18n/messages"
const PORTRAIT_SRC: string | undefined = undefined

export function TutorialPortrait({
  src = PORTRAIT_SRC,
  alt,
}: {
  src?: string
  alt?: string
}) {
  const t = useT()
  if (!src) return null

  return (
    <img
      className="tut-portrait__img"
      src={src}
      alt={alt ?? t("tutorial.portrait.alt")}
      draggable={false}
    />
  )
}

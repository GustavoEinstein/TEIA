import React from "react"
import { getBadgeSvgDataUrl, parseBadgeIcon, BADGE_SYMBOLS } from "../utils/badgeEmblems"

const BadgeEmblem = ({ icone, size = 48, className = "" }) => {
  const { symbol } = React.useMemo(() => parseBadgeIcon(icone), [icone])
  const label = React.useMemo(
    () => BADGE_SYMBOLS.find((s) => s.id === symbol)?.label || "Medalha",
    [symbol],
  )
  const src = React.useMemo(() => getBadgeSvgDataUrl(icone, size * 2), [icone, size])

  return (
    <img
      src={src}
      width={size}
      height={size}
      alt={`Medalha ${label}`}
      className={`shrink-0 select-none drop-shadow-sm ${className}`}
      style={{ width: size, height: size }}
      draggable={false}
    />
  )
}

export default BadgeEmblem

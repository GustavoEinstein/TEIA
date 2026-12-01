import React from "react"
import {
  getAvatarTraits,
  getCharacterSvgDataUrl,
} from "../utils/rankingCharacters"

const RankingAvatar3D = ({
  seed,
  size = 64,
  className = "",
  animated = false,
}) => {
  const traits = React.useMemo(() => getAvatarTraits(seed), [seed])
  const dataUrl = React.useMemo(() => getCharacterSvgDataUrl(seed), [seed])

  return (
    <img
      src={dataUrl}
      width={size}
      height={size}
      alt={`Avatar ${traits.species.label}`}
      className={`rounded-full select-none object-cover ${animated ? "animate-avatar-float" : ""} ${className}`}
      style={{ width: size, height: size }}
      draggable={false}
    />
  )
}

export default RankingAvatar3D

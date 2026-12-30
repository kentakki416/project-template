// `ssr: false` は Client Component の中でしか使えないので、この部品だけを Client Component にする
"use client"

import dynamic from "next/dynamic"

/**
 * DOM と Canvas を使う Lottie のプレイヤーを、ブラウザでだけ読み込む
 */
const DotLottieReact = dynamic(
  async () => import("@lottiefiles/dotlottie-react").then((mod) => mod.DotLottieReact),
  { ssr: false },
)

/**
 * ボットの Lottie アニメーションを繰り返し再生する
 */
export function UserBotAnimation() {
  return (
    <div className="h-48 w-48">
      <DotLottieReact autoplay loop src="/kenttaki-bot.lottie" />
    </div>
  )
}

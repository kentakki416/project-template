import { useEffect, useState } from "react"
import { useColorScheme as useRNColorScheme } from "react-native"

/**
 * web で端末の配色（light・dark）を返す。描画の後（hydration の後）までは light を返す
 */
export function useColorScheme() {
  /**
   * 静的な描画（static rendering）に対応するため、端末の配色はブラウザ側で読み直す
   */
  const [hasHydrated, setHasHydrated] = useState(false)

  useEffect(() => {
    setHasHydrated(true)
  }, [])

  const colorScheme = useRNColorScheme()

  if (hasHydrated) {
    return colorScheme
  }

  return "light"
}

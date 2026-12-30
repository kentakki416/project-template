import { useEffect, useState } from "react"
import { useColorScheme as useRNColorScheme } from "react-native"

/**
 * web で端末の配色（light・dark）を返す。描画の後（hydration の後）までは light を返す
 */
export function useColorScheme() {
  // static rendering で描いた HTML と、ブラウザでの最初の描画を合わせるため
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

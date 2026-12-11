import { Colors } from "@/const/theme"
import { useColorScheme } from "@/hooks/use-color-scheme"

/**
 * 端末の配色（light・dark）での色を返す。props にその配色の色があればそれ、無ければ Colors の colorName の色
 */
export function useThemeColor(
  props: { light?: string; dark?: string },
  colorName: keyof typeof Colors.light & keyof typeof Colors.dark
) {
  const theme = useColorScheme() ?? "light"
  const colorFromProps = props[theme]

  if (colorFromProps) {
    return colorFromProps
  } else {
    return Colors[theme][colorName]
  }
}

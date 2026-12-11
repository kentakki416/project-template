import { View, type ViewProps } from "react-native"

import { useThemeColor } from "@/hooks/use-theme-color"

export type ThemedViewProps = ViewProps & {
  lightColor?: string;
  darkColor?: string;
}

/**
 * 端末の配色に合わせた背景の色の View
 */
export function ThemedView({ style, lightColor, darkColor, ...otherProps }: ThemedViewProps) {
  const backgroundColor = useThemeColor({ light: lightColor, dark: darkColor }, "background")

  return <View style={[{ backgroundColor }, style]} {...otherProps} />
}

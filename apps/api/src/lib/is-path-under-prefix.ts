/**
 * パスが prefix と同じか、`/` で区切った prefix の下にあるかを返す。大文字小文字は区別しない
 */
export const isPathUnderPrefix = (path: string, prefix: string): boolean => {
  // Express 5 の mount と Router は大文字小文字を区別しないので、ここでも区別しない。
  // 区別すると、`/API/Health` が Router には届くのに、公開のパスと判定されずに 401 になる
  const normalizedPath = path.toLowerCase()
  const normalizedPrefix = prefix.toLowerCase()
  // `path.startsWith(prefix)` だけだと、prefix が `/api/auth/github` のときに `/api/auth/github-foo` も通してしまう
  return normalizedPath === normalizedPrefix || normalizedPath.startsWith(`${normalizedPrefix}/`)
}

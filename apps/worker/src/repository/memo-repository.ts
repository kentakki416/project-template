import type { Memo } from "@repo/domain"

/**
 * 戻り値は Drizzle の型ではなく `@repo/domain` の型にし、jobs のハンドラを DB の行の型に依存させない
 */
export interface MemoRepository {
  findById(id: number): Promise<Memo | null>
}

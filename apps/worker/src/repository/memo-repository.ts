import type { Memo } from "@repo/domain"

export interface MemoRepository {
  findById(id: number): Promise<Memo | null>
}

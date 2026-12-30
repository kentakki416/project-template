import { DrizzleClient, lt, memos } from "@repo/db"

import type { MemoRepository } from "../memo-repository"

export class DrizzleMemoRepository implements MemoRepository {
  private _db: DrizzleClient

  constructor(db: DrizzleClient) {
    this._db = db
  }

  public async deleteOlderThan(threshold: Date): Promise<number> {
    const deleteResult = await this._db.delete(memos).where(lt(memos.createdAt, threshold))
    return deleteResult.rowCount ?? 0
  }
}

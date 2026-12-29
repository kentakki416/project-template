import { MemoRepository } from "../../../src/repository"
import { createMemo, deleteMemo, updateMemo } from "../../../src/service/memo-service"
import { FakeEventTracker } from "../../fake-event-tracker"

/**
 * ID 5 のメモを作る
 */
const buildMemo = () => ({
  id: 5,
  body: "body",
  title: "title",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
})

/**
 * MemoRepository の mock を作る。作成・取得・更新は buildMemo のメモを返し、overrides でメソッドを差し替えられる
 */
const buildRepo = (overrides: Partial<MemoRepository> = {}): MemoRepository => ({
  create: vi.fn(async () => buildMemo()),
  deleteById: vi.fn(async () => undefined),
  findAll: vi.fn(async () => []),
  findById: vi.fn(async () => buildMemo()),
  update: vi.fn(async () => buildMemo()),
  ...overrides,
})

describe("memo-service の行動イベント送出", () => {
  describe("正常系", () => {
    it("createMemo 成功時に memo_created を memo_id 付きで記録する", async () => {
      const eventTracker = new FakeEventTracker()

      await createMemo({ data: { body: "b", title: "t" }, userId: 42 }, { memoRepository: buildRepo() }, { eventTracker })

      expect(eventTracker.inputs).toEqual([
        { name: "memo_created", properties: { memo_id: 5 }, source: "api", userId: 42 },
      ])
    })

    it("updateMemo 成功時に memo_updated を記録する", async () => {
      const eventTracker = new FakeEventTracker()

      await updateMemo({ data: { body: "b", title: "t" }, id: 5, userId: 42 }, { memoRepository: buildRepo() }, { eventTracker })

      expect(eventTracker.inputs.map((i) => i.name)).toEqual(["memo_updated"])
    })

    it("deleteMemo 成功時に memo_deleted を記録する", async () => {
      const eventTracker = new FakeEventTracker()

      await deleteMemo({ id: 5, userId: 42 }, { memoRepository: buildRepo() }, { eventTracker })

      expect(eventTracker.inputs).toEqual([
        { name: "memo_deleted", properties: { memo_id: 5 }, source: "api", userId: 42 },
      ])
    })
  })

  describe("異常系", () => {
    it("未ログイン（userId が undefined）のときイベントを記録しない", async () => {
      const eventTracker = new FakeEventTracker()

      await deleteMemo({ id: 5, userId: undefined }, { memoRepository: buildRepo() }, { eventTracker })

      expect(eventTracker.inputs).toHaveLength(0)
    })

    it("メモが存在せず失敗したときはイベントを記録しない", async () => {
      const eventTracker = new FakeEventTracker()
      const repo = buildRepo({ findById: vi.fn(async () => null) })

      const result = await deleteMemo({ id: 999, userId: 42 }, { memoRepository: repo }, { eventTracker })

      expect(result.ok).toBe(false)
      expect(eventTracker.inputs).toHaveLength(0)
    })

    /**
     * service は track() を try/catch で包まない。
     *
     * 「分析イベントの失敗でユーザーのリクエストを失敗させない」という不変条件は
     * **EventTracker の実装側が守る**（queue に入れる実装は内部で catch する。
     * 検証は packages/events のテスト）。service まで防御的に書くと全呼び出しが
     * try/catch だらけになるため、契約で担保する方針にしている。
     *
     * このテストはその契約を明示するためのもの。実装が契約を破ると
     * リクエストが失敗する、という事実を記録しておく。
     */
    it("EventTracker の実装が throw するとリクエストまで失敗する（契約違反の場合）", async () => {
      const contractViolatingTracker = {
        flush: async () => undefined,
        track: () => {
          throw new Error("tracker exploded")
        },
        trackAll: () => undefined,
      }

      await expect(
        deleteMemo({ id: 5, userId: 42 }, { memoRepository: buildRepo() }, { eventTracker: contractViolatingTracker }),
      ).rejects.toThrow("tracker exploded")
    })
  })
})

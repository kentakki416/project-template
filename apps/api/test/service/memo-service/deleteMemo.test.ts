import { Memo } from "@repo/domain"

import { MemoRepository } from "../../../src/repository"
import { deleteMemo } from "../../../src/service/memo-service"
import { FakeEventTracker } from "../../fake-event-tracker"

const mockFindById = vi.fn<(_0: number) => Promise<Memo | null>>()
const mockDeleteById = vi.fn<(_0: number) => Promise<void>>()

const mockMemoRepository: MemoRepository = {
  create: vi.fn(),
  deleteById: mockDeleteById,
  findAll: vi.fn(),
  findById: mockFindById,
  update: vi.fn(),
}

const eventTracker = new FakeEventTracker()

describe("deleteMemo", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("メモが存在する場合、削除して ok: true を返す", async () => {
    const existingMemo: Memo = {
      id: 1,
      body: "Test Body",
      title: "Test Title",
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    mockFindById.mockResolvedValue(existingMemo)
    mockDeleteById.mockResolvedValue(undefined)

    const result = await deleteMemo({ id: 1, userId: 1 }, { memoRepository: mockMemoRepository }, { eventTracker })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual({ deleted: true })
    }
    expect(mockFindById).toHaveBeenCalledWith(1)
    expect(mockDeleteById).toHaveBeenCalledWith(1)
  })

  it("メモが存在しない場合、ok: false と NOT_FOUND エラーを返す", async () => {
    mockFindById.mockResolvedValue(null)

    const result = await deleteMemo({ id: 999, userId: 1 }, { memoRepository: mockMemoRepository }, { eventTracker })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.type).toBe("NOT_FOUND")
      expect(result.error.statusCode).toBe(404)
      expect(result.error.message).toBe("Memo not found")
    }
    expect(mockFindById).toHaveBeenCalledWith(999)
    expect(mockDeleteById).not.toHaveBeenCalled()
  })

  it("データベースエラー時にエラーをスローする", async () => {
    const mockError = new Error("Database connection failed")
    mockFindById.mockRejectedValue(mockError)

    await expect(deleteMemo({ id: 1, userId: 1 }, { memoRepository: mockMemoRepository }, { eventTracker })).rejects.toThrow(
      "Database connection failed"
    )
    expect(mockFindById).toHaveBeenCalledWith(1)
  })
})

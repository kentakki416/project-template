import { Memo } from "@repo/domain"

import { CreateMemoInput, MemoRepository } from "../../../src/repository"
import { createMemo } from "../../../src/service/memo-service"
import { FakeEventTracker } from "../../fake-event-tracker"

const mockCreate = vi.fn<(_0: CreateMemoInput) => Promise<Memo>>()

const mockMemoRepository: MemoRepository = {
  create: mockCreate,
  deleteById: vi.fn(),
  findAll: vi.fn(),
  findById: vi.fn(),
  update: vi.fn(),
}

const eventTracker = new FakeEventTracker()

describe("createMemo", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("メモを作成して ok: true で返す", async () => {
    const input: CreateMemoInput = {
      body: "New Body",
      title: "New Title",
    }

    const mockMemo: Memo = {
      id: 1,
      body: "New Body",
      title: "New Title",
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    mockCreate.mockResolvedValue(mockMemo)

    const result = await createMemo({ data: input, userId: 1 }, { memoRepository: mockMemoRepository }, { eventTracker })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual(mockMemo)
    }
    expect(mockCreate).toHaveBeenCalledWith(input)
    expect(mockCreate).toHaveBeenCalledTimes(1)
  })

  it("データベースエラー時にエラーをスローする", async () => {
    const input: CreateMemoInput = {
      body: "New Body",
      title: "New Title",
    }

    const mockError = new Error("Database connection failed")
    mockCreate.mockRejectedValue(mockError)

    await expect(createMemo({ data: input, userId: 1 }, { memoRepository: mockMemoRepository }, { eventTracker })).rejects.toThrow(
      "Database connection failed"
    )
    expect(mockCreate).toHaveBeenCalledWith(input)
  })
})

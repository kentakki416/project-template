import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { createStorage } from "../src"

describe("LocalStorage", () => {
  let baseDir: string

  beforeEach(async () => {
    baseDir = await mkdtemp(join(tmpdir(), "local-storage-"))
  })

  afterEach(async () => {
    await rm(baseDir, { force: true, recursive: true })
  })

  describe("save", () => {
    describe("正常系", () => {
      it("baseDir の下の key のパスに書き、publicUrlPrefix と key をつないだ URL を返す", async () => {
        const storage = createStorage({ baseDir, publicUrlPrefix: "http://localhost:8080/uploads", type: "local" })

        const url = await storage.save("badges/1.png", Buffer.from("png"))

        expect(url).toBe("http://localhost:8080/uploads/badges/1.png")
        expect(await readFile(join(baseDir, "badges/1.png"), "utf8")).toBe("png")
      })

      it("publicUrlPrefix が / で終わっても、URL の / を重ねない", async () => {
        const storage = createStorage({ baseDir, publicUrlPrefix: "http://localhost:8080/uploads//", type: "local" })

        const url = await storage.save("badges/1.png", Buffer.from("png"))

        expect(url).toBe("http://localhost:8080/uploads/badges/1.png")
      })

      it.each(["..cache/1.png", "badges/..1.png", "..1.png"])("`..` で始まる名前を含む key %j でも、baseDir の中なら書く", async (key) => {
        const storage = createStorage({ baseDir, publicUrlPrefix: "http://localhost:8080/uploads", type: "local" })

        await storage.save(key, Buffer.from("png"))

        expect(await readFile(join(baseDir, key), "utf8")).toBe("png")
      })
    })

    describe("異常系", () => {
      it.each(["../outside.png", "badges/../../outside.png", "..", "", "."])("baseDir の外か baseDir そのものを指す key %j は throw する", async (key) => {
        const storage = createStorage({ baseDir: join(baseDir, "uploads"), publicUrlPrefix: "http://localhost:8080/uploads", type: "local" })

        await expect(storage.save(key, Buffer.from("png"))).rejects.toThrow()
      })
    })
  })

  describe("delete", () => {
    describe("正常系", () => {
      it("`..` で始まる名前の key のファイルも消す", async () => {
        const storage = createStorage({ baseDir, publicUrlPrefix: "http://localhost:8080/uploads", type: "local" })
        await storage.save("..cache/1.png", Buffer.from("png"))

        await storage.delete("..cache/1.png")

        await expect(readFile(join(baseDir, "..cache/1.png"))).rejects.toThrow()
      })
    })

    describe("異常系", () => {
      it("baseDir の外を指す key は throw する", async () => {
        const storage = createStorage({ baseDir: join(baseDir, "uploads"), publicUrlPrefix: "http://localhost:8080/uploads", type: "local" })

        await expect(storage.delete("../outside.png")).rejects.toThrow()
      })
    })
  })
})

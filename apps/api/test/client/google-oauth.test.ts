import { OAuth2Client } from "google-auth-library"

import { GoogleOAuthClient } from "../../src/client/google-oauth"

/**
 * google-auth-library の getToken が投げる GaxiosError と同じく、token のエンドポイントの応答を response に持つエラーを作る
 */
const createTokenEndpointError = (status: number, data: Record<string, string>): Error =>
  Object.assign(new Error(data.error), { response: { data, status } })

const REDIRECT_URI = "http://localhost:3000/api/auth/callback/google"

describe("GoogleOAuthClient.getUserInfo", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe("異常系", () => {
    it("Google が code を invalid_grant で拒んだら、null を返す", async () => {
      vi.spyOn(OAuth2Client.prototype, "getToken").mockRejectedValue(
        createTokenEndpointError(400, { error: "invalid_grant", error_description: "Bad Request" }),
      )
      const client = new GoogleOAuthClient("client-id", "client-secret")

      await expect(client.getUserInfo("expired-code", REDIRECT_URI)).resolves.toBeNull()
    })

    it("invalid_grant 以外の拒否（redirect_uri_mismatch）は、そのまま投げる", async () => {
      const error = createTokenEndpointError(400, { error: "redirect_uri_mismatch", error_description: "Bad Request" })
      vi.spyOn(OAuth2Client.prototype, "getToken").mockRejectedValue(error)
      const client = new GoogleOAuthClient("client-id", "client-secret")

      await expect(client.getUserInfo("code", REDIRECT_URI)).rejects.toBe(error)
    })

    it("token のエンドポイントの応答を持たないエラー（通信の失敗など）は、そのまま投げる", async () => {
      const error = new Error("socket hang up")
      vi.spyOn(OAuth2Client.prototype, "getToken").mockRejectedValue(error)
      const client = new GoogleOAuthClient("client-id", "client-secret")

      await expect(client.getUserInfo("code", REDIRECT_URI)).rejects.toBe(error)
    })
  })
})

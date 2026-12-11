export interface RefreshTokenRepository {
  /**
   * jti の refresh token の記録を消し、その refresh token を使えなくする。記録が無ければ何もしない
   */
  delete(jti: string): Promise<void>
  /**
   * jti の refresh token の持ち主の ID を返す。記録が無い（消した・期限が切れた）ときは null
   */
  findUserId(jti: string): Promise<number | null>
  /**
   * jti の refresh token を、持ち主の ID と一緒に ttlSeconds 秒の間だけ記録する
   */
  save(jti: string, userId: number, ttlSeconds: number): Promise<void>
}

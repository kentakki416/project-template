export class Memo {
  public id!: string
  public title!: string
  public body!: string
  public created_at!: string

  /**
   * api から受け取ったメモの項目をそのまま写す
   */
  constructor(data: Memo) {
    Object.assign(this, data)
  }
}
declare const transactionContextBrand: unique symbol

/**
 * トランザクションを表す、中身の無い型。中身（Drizzle のトランザクション）は repository の実装だけが取り出し、service と controller が Drizzle の型に依らないようにする
 */
export type TransactionContext = {
  readonly [transactionContextBrand]: true
}

export interface TransactionRunner {
  /**
   * fn を 1 つのトランザクションの中で実行し、fn の戻り値を返す。fn の中で Repository に `tx` を渡した書き込みは、
   * すべてそのトランザクションで実行され、fn が throw すると全部巻き戻る
   */
  run<T>(fn: (tx: TransactionContext) => Promise<T>): Promise<T>
}

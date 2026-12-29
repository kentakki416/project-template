/* eslint-disable no-console */
import { databaseUrl } from "../migrate/env"
import { createDrizzleClient } from "../src/drizzle/client"
import { admins, authAccounts, users } from "../src/drizzle/schema"

const db = createDrizzleClient({ url: databaseUrl })

type DevUserSeed = {
  email: string
  name: string
}

/**
 * dev-login（`/api/auth/dev-login`）でログインできる開発用ユーザー
 */
const devUsers: DevUserSeed[] = [
  { email: "alice@dev.local", name: "Alice (dev)" },
  { email: "bob@dev.local", name: "Bob (dev)" },
]

/**
 * 開発用のユーザー（devUsers）を、email が同じなら名前を更新して入れ、provider が dev のログイン方法を無ければ紐付ける
 */
const seedDevUsers = async () => {
  for (const devUser of devUsers) {
    const [user] = await db
      .insert(users)
      .values({ email: devUser.email, name: devUser.name })
      .onConflictDoUpdate({
        set: { name: devUser.name, updatedAt: new Date() },
        target: users.email,
      })
      .returning()
    if (!user) throw new Error(`Failed to upsert dev user: ${devUser.email}`)

    /**
     * provider を "dev" にして、Google のアカウントと衝突させずに dev ユーザーを識別する
     */
    await db
      .insert(authAccounts)
      .values({ provider: "dev", providerAccountId: devUser.email, userId: user.id })
      .onConflictDoNothing({ target: [authAccounts.provider, authAccounts.providerAccountId] })
    console.log(`Seeded dev user: ${devUser.email} (id=${user.id})`)
  }
}

/**
 * dev-login で使う開発用の admin
 */
const DEV_ADMIN_EMAIL = "admin@dev.local"

/**
 * 開発用の admin（DEV_ADMIN_EMAIL）を、無ければ admins に足す
 */
const seedDevAdmin = async () => {
  await db
    .insert(admins)
    .values({ email: DEV_ADMIN_EMAIL, name: "Admin (dev)" })
    .onConflictDoNothing({ target: admins.email })
  console.log(`Seeded dev admin: ${DEV_ADMIN_EMAIL}`)
}

/**
 * NODE_ENV が production なら何もせず、それ以外は開発用ユーザーと admin を投入する
 */
const seedDevData = async () => {
  if (process.env.NODE_ENV === "production") {
    console.log("Skip seeding: NODE_ENV=production")
    return
  }
  await seedDevUsers()
  await seedDevAdmin()
  console.log("Seed completed (PostgreSQL)")
}

seedDevData()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })

import { fileURLToPath } from 'node:url'
import { createLogger } from '@monibot/logger'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { createDb } from './client'
import { findDuplicateEvaluations } from './queries/duplicate-evaluations'

const logger = createLogger('DbMigrate')

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  logger.error('DATABASE_URL is not set')
  process.exit(1)
}

const db = createDb(databaseUrl, { max: 1 })
const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url))

try {
  // One evaluation per student and session is a constraint since migration 0008. Which of two
  // answers to keep is the researcher's decision, never the migration's.
  const duplicates = await findDuplicateEvaluations(db)
  if (duplicates.length > 0) {
    logger.error(
      'Not migrated: some students have more than one evaluation of the same session. Export them, delete from user_evaluations the ones that do not count, and migrate again',
      { duplicates }
    )
    process.exitCode = 1
  } else {
    await migrate(db, { migrationsFolder })
    logger.info('Migrations applied', { migrationsFolder })
  }
} catch (error) {
  logger.error('Migration failed', { error })
  process.exitCode = 1
} finally {
  await db.$client.end()
}

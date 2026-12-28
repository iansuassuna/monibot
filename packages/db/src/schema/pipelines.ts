import type { PipelineConfig } from '@monibot/types'
import { integer, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'

/**
 * Every configuration the server has offered for new sessions. Rows are only added: another
 * configuration of the same pipeline is its next version.
 */
export const pipelineVersions = pgTable(
  'pipeline_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Which pipeline this is a version of; stable while the name and the models change. */
    pipelineKey: text('pipeline_key').notNull(),
    version: integer('version').notNull(),
    name: text('name').notNull(),
    config: jsonb('config').$type<PipelineConfig>().notNull(),
    /** Hash of `name` and `config`: going back to an earlier configuration reuses its version. */
    fingerprint: text('fingerprint').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('pipeline_versions_key_version_unique').on(table.pipelineKey, table.version),
    unique('pipeline_versions_key_fingerprint_unique').on(table.pipelineKey, table.fingerprint),
  ]
)

export type PipelineVersionRow = typeof pipelineVersions.$inferSelect

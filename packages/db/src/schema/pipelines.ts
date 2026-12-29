import type { PipelineConfigV2, StoredPipelineConfig } from '@monibot/types'
import { sql } from 'drizzle-orm'
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

/**
 * Every configuration that new sessions could be created with: the server's own and the ones
 * researchers published. Rows are only added: another
 * configuration of the same pipeline is its next version.
 */
export const pipelineVersions = pgTable(
  'pipeline_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Which pipeline this is a version of: `local`, `hosted`, or the id of a row in `pipelines`. */
    pipelineKey: text('pipeline_key').notNull(),
    version: integer('version').notNull(),
    name: text('name').notNull(),
    config: jsonb('config').$type<StoredPipelineConfig>().notNull(),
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

/**
 * Pipelines made by researchers. The draft can change at any time and runs in no session; publishing
 * records it in `pipeline_versions`. Archived ones stay, because old sessions point to their
 * versions.
 */
export const pipelines = pgTable(
  'pipelines',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    draft: jsonb('draft').$type<PipelineConfigV2>().notNull(),
    /** Goes up with every change of the draft, so that nobody saves over someone else's. */
    draftRevision: integer('draft_revision').notNull().default(1),
    /** What new sessions get. A pointer, since restoring an old configuration reuses its version. */
    publishedVersionId: uuid('published_version_id').references(() => pipelineVersions.id),
    /** Already chosen in *Nova sessão*. Without one, the server's own default is. */
    isDefault: boolean('is_default').notNull().default(false),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('pipelines_one_default').on(table.isDefault).where(sql`${table.isDefault}`),
  ]
)

export type PipelineRow = typeof pipelines.$inferSelect

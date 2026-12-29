import {
  CONNECTION_REACHABILITIES,
  type ConnectionProblem,
  type ConnectionVoice,
  type ModelOption,
} from '@monibot/types'
import {
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'

export const connectionReachabilityEnum = pgEnum(
  'connection_reachability',
  CONNECTION_REACHABILITIES
)

/**
 * Services researchers added for the stages of a pipeline. The ones set by environment variables
 * are not here. Rows are never deleted: recorded pipelines name them.
 */
export const connections = pgTable('connections', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * Where a connection points. The endpoint and the adapter never change: another one is the next
 * revision, and pipelines keep the one they were saved with. Only the last test is updated.
 */
export const connectionRevisions = pgTable(
  'connection_revisions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => connections.id),
    revision: integer('revision').notNull(),
    adapterId: text('adapter_id').notNull(),
    endpoint: text('endpoint').notNull(),
    needsCredential: boolean('needs_credential').notNull(),
    /** From the API's last test: the worker may be on another network. */
    reachability: connectionReachabilityEnum('reachability').notNull().default('not_verified'),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    problem: text('problem').$type<ConnectionProblem>(),
    credentialProved: boolean('credential_proved'),
    /** What the service said it offers. */
    models: jsonb('models')
      .$type<Omit<ModelOption, 'connectionRevisionId'>[]>()
      .notNull()
      .default([]),
    /** Of the account, for every model. `null`: the service has no such list, or was not asked. */
    voices: jsonb('voices').$type<ConnectionVoice[]>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique('connection_revisions_number_unique').on(table.connectionId, table.revision)]
)

/**
 * Sealed by the API (`credential-vault.ts`), never in plain text. One per revision and not per
 * connection, so that a key never follows the connection to another endpoint by itself.
 */
export const connectionCredentials = pgTable('connection_credentials', {
  revisionId: uuid('revision_id')
    .primaryKey()
    .references(() => connectionRevisions.id),
  sealed: text('sealed').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export type ConnectionRow = typeof connections.$inferSelect
export type ConnectionRevisionRow = typeof connectionRevisions.$inferSelect

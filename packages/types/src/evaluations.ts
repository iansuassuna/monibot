import { z } from 'zod'
import { isoDateTimeSchema, likertSchema, uuidSchema } from './common'
import { SUS_ITEM_COUNT, TAM_ITEM_COUNT } from './constants'

/** The 10 SUS items in questionnaire order, each on a 1–5 Likert scale. */
export const susAnswersSchema = z.array(likertSchema).length(SUS_ITEM_COUNT)
export type SusAnswers = z.infer<typeof susAnswersSchema>

/** The items of one TAM construct in questionnaire order, each on a 1–5 Likert scale. */
export const tamAnswersSchema = z.array(likertSchema).length(TAM_ITEM_COUNT)
export type TamAnswers = z.infer<typeof tamAnswersSchema>

export const createUserEvaluationSchema = z.object({
  sessionId: uuidSchema,
  susAnswers: susAnswersSchema,
  tamPerceivedUsefulnessAnswers: tamAnswersSchema,
  tamPerceivedEaseOfUseAnswers: tamAnswersSchema,
  /** Required with an avatar, omitted without one: see `evaluationSchemaFor`. */
  avatarNaturalnessScore: likertSchema.nullable().default(null),
  comments: z.string().trim().max(5000).default(''),
})
export type CreateUserEvaluation = z.infer<typeof createUserEvaluationSchema>

/** The evaluation a session accepts: the avatar is rated if, and only if, the session had one. */
export const evaluationSchemaFor = ({ avatarEnabled }: { avatarEnabled: boolean }) =>
  createUserEvaluationSchema.refine(
    (evaluation) => (evaluation.avatarNaturalnessScore !== null) === avatarEnabled,
    {
      path: ['avatarNaturalnessScore'],
      message: avatarEnabled
        ? 'avatarNaturalnessScore is required for a session with an avatar'
        : 'avatarNaturalnessScore must be null for an audio-only session',
    }
  )

/** What the questionnaire of a session asks besides SUS, TAM and comments. */
export const questionnaireSchema = z.object({
  /** Whether to rate the avatar. By then the student has seen whether there was one. */
  avatarRated: z.boolean(),
})
export type Questionnaire = z.infer<typeof questionnaireSchema>

export const userEvaluationSchema = z.object({
  id: uuidSchema,
  sessionId: uuidSchema,
  userId: z.string().nullable(),
  susAnswers: susAnswersSchema,
  susCalculatedScore: z.number().min(0).max(100),
  /** `null` in evaluations recorded before the individual answers were. */
  tamPerceivedUsefulnessAnswers: tamAnswersSchema.nullable(),
  tamPerceivedEaseOfUseAnswers: tamAnswersSchema.nullable(),
  tamPerceivedUsefulness: z.number().min(1).max(5),
  tamPerceivedEaseOfUse: z.number().min(1).max(5),
  avatarNaturalnessScore: z.number().min(1).max(5).nullable(),
  comments: z.string(),
  createdAt: isoDateTimeSchema,
})
export type UserEvaluation = z.infer<typeof userEvaluationSchema>

export const EXPORT_DATASETS = [
  'evaluations',
  'interactions',
  'discarded-turns',
  'participants',
] as const

export const evaluationExportQuerySchema = z.object({
  dataset: z.enum(EXPORT_DATASETS).default('evaluations'),
  format: z.enum(['csv', 'json']).default('csv'),
  /** Only this session's rows; every session when absent. */
  sessionId: uuidSchema.optional(),
})
export type EvaluationExportQuery = z.infer<typeof evaluationExportQuerySchema>

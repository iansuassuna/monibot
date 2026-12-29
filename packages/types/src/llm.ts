/** Sampling temperature of the tutor, the same in calls and in the playground. */
export const TUTOR_TEMPERATURE = 0.4

/** `llmProvider` of a model that runs in the deployment's own Ollama; any other value is a host. */
export const LOCAL_LLM_PROVIDER = 'ollama'

export const LLM_REASONING_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high'] as const
export type ReasoningEffort = (typeof LLM_REASONING_EFFORTS)[number]

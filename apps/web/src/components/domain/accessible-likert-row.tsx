'use client'

import { LIKERT_MAX, LIKERT_MIN } from '@monibot/types'
import { FieldError, FieldLegend, FieldSet } from '@/components/ui/field'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { LIKERT_LABELS } from '@/lib/questionnaires'
import { cn } from '@/lib/utils'

export interface LikertOption {
  point: number
  label: string
}

export interface LikertErrorEntry {
  anchorId: string
  focusTargetId: string
  label: string
}

export interface AccessibleLikertRowProps {
  /** Stable anchor ID for ErrorSummary jump links (also scopes radio option IDs). */
  id: string
  name: string
  statement: string
  number?: number
  value: number | undefined
  onChange: (value: number) => void
  invalid?: boolean
  errorMessage?: string
}

/** Returns the ordered 1..5 Likert points paired with their explicit pt-BR anchors. */
export function buildLikertOptions(): readonly LikertOption[] {
  return Array.from({ length: LIKERT_MAX - LIKERT_MIN + 1 }, (_, index) => {
    const point = LIKERT_MIN + index
    return {
      point,
      label: LIKERT_LABELS[index] ?? String(point),
    }
  })
}

/** Stable DOM ID for an evaluation question fieldset so ErrorSummary links can jump to it. */
export function likertItemAnchorId(fieldName: string, index?: number): string {
  return index === undefined ? `eval-${fieldName}` : `eval-${fieldName}-${index}`
}

/** Stable DOM ID for an individual radio option inside a Likert row. */
export function likertOptionInputId(anchorId: string, point: number): string {
  return `${anchorId}-opt-${point}`
}

/** Collects unanswered statements in a Likert group for the top-of-form ErrorSummary. */
export function buildLikertErrorSummary(
  fieldName: string,
  statements: readonly string[],
  values: readonly (number | undefined)[],
  numbered = false
): LikertErrorEntry[] {
  const missing: LikertErrorEntry[] = []
  for (let index = 0; index < statements.length; index += 1) {
    if (values[index] !== undefined) continue
    const statement = statements[index]
    if (!statement) continue
    const anchorId = likertItemAnchorId(fieldName, index)
    missing.push({
      anchorId,
      focusTargetId: likertOptionInputId(anchorId, LIKERT_MIN),
      label: numbered ? `Item ${index + 1}: ${statement}` : statement,
    })
  }
  return missing
}

const LIKERT_OPTIONS = buildLikertOptions()

/**
 * Calm, zero-bias 5-point Likert row (Stitch Screen 7) built over CLI `FieldSet` + `RadioGroup`.
 * Enforces >=44x44px hit targets, visible pt-BR labels on every breakpoint (horizontal 5-column
 * grid on >=640px, stacked 48px labeled rows below 640px), GOV.UK high-contrast dual focus ring
 * (`#ffdd00`/`#0b0c0c`), 5px destructive left accent when invalid, and zero auto-advance.
 */
export function AccessibleLikertRow({
  id,
  name,
  statement,
  number,
  value,
  onChange,
  invalid = false,
  errorMessage = 'Selecione uma opção de 1 a 5 para esta afirmação.',
}: AccessibleLikertRowProps) {
  const errorId = `${id}-error`

  return (
    // The bar sits on a wrapper because a fieldset starts its side borders halfway down the legend.
    // It takes its width from the padding, in the card's gutter, so the options never move.
    <div className={cn('-ml-3 pl-3', invalid && 'border-l-[5px] border-l-destructive pl-[7px]')}>
      <FieldSet
        id={id}
        data-invalid={invalid ? 'true' : undefined}
        className="has-[>[data-slot=radio-group]]:gap-2"
      >
        <FieldLegend
          variant="label"
          className="mb-2 text-pretty font-medium text-foreground text-sm leading-5"
        >
          {number !== undefined && (
            <span className="mr-1.5 font-mono font-semibold text-muted-foreground tabular-nums">
              {number}.
            </span>
          )}
          {statement}
        </FieldLegend>

        {invalid && (
          <FieldError id={errorId} className="font-medium text-xs">
            {errorMessage}
          </FieldError>
        )}

        <RadioGroup
          name={name}
          value={value === undefined ? '' : String(value)}
          onValueChange={(next) => {
            const parsed = Number(next)
            if (Number.isInteger(parsed) && parsed >= LIKERT_MIN && parsed <= LIKERT_MAX) {
              onChange(parsed)
            }
          }}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          className="grid grid-cols-1 gap-2 sm:grid-cols-5"
        >
          {LIKERT_OPTIONS.map((option) => {
            const optionId = likertOptionInputId(id, option.point)
            const selected = value === option.point

            return (
              <label
                key={option.point}
                htmlFor={optionId}
                className={cn(
                  'likert-option relative flex min-h-12 cursor-pointer flex-row items-center justify-start gap-3 rounded-lg border border-input bg-card px-3 py-2 text-left hover:bg-muted/60 sm:min-h-[56px] sm:flex-col sm:justify-center sm:gap-1 sm:px-2 sm:py-1.5 sm:text-center',
                  'has-[:focus-visible]:border-focus-high-contrast-ink has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-focus-high-contrast-ink has-[:focus-visible]:outline-offset-0 has-[:focus-visible]:shadow-[0_0_0_6px_var(--focus-high-contrast)]',
                  // The 2px frame lies over the 1px border: a thicker border would move the text.
                  'after:pointer-events-none after:absolute after:-inset-px after:rounded-lg after:border-2 after:border-primary after:opacity-0',
                  selected &&
                    'border-primary bg-accent text-accent-foreground after:opacity-100 hover:bg-accent'
                )}
              >
                <span className="flex shrink-0 items-center gap-2 sm:gap-1.5">
                  <RadioGroupItem
                    id={optionId}
                    value={String(option.point)}
                    className="size-4 border-muted-foreground/70 focus-visible:border-foreground focus-visible:ring-0 data-[state=checked]:border-primary data-[state=checked]:bg-primary"
                  />
                  <span
                    className={cn(
                      'font-mono font-semibold text-[13px] tabular-nums sm:text-[12.5px]',
                      selected ? 'text-accent-foreground' : 'text-foreground'
                    )}
                  >
                    {option.point}
                  </span>
                </span>
                <span
                  className={cn(
                    'text-[13px] leading-4 sm:text-[11px] sm:leading-[13px]',
                    selected ? 'font-semibold text-accent-foreground' : 'text-muted-foreground'
                  )}
                >
                  {option.label}
                </span>
              </label>
            )
          })}
        </RadioGroup>
      </FieldSet>
    </div>
  )
}

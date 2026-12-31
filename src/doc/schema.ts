import { z } from "zod";

export const MAX_SCREENSHOT_PLACEHOLDERS = 3;

export const ManualStepSchema = z.object({
  stepNumber: z.number().int().positive(),
  action: z.string().min(1),
  screenshotPlaceholder: z.string().min(1).optional(),
  developerNotes: z.array(z.string().min(1)).default([]),
});

export const ManualDraftSchema = z.object({
  title: z.string().min(1),
  systemName: z.string().min(1),
  scopeName: z.string().min(1),
  targetRole: z.string().min(1),
  language: z.string().min(2),
  purpose: z.string().min(1),
  prerequisites: z.array(z.string().min(1)).default([]),
  steps: z.array(ManualStepSchema).min(1),
  expectedResult: z.string().min(1),
  generalDeveloperNotes: z.array(z.string().min(1)).default([]),
});

export type ManualStep = z.infer<typeof ManualStepSchema>;
export type ManualDraft = z.infer<typeof ManualDraftSchema>;

export function enforceScreenshotCap(
  draft: ManualDraft,
  maxPlaceholders: number = MAX_SCREENSHOT_PLACEHOLDERS,
): { draft: ManualDraft; droppedCount: number } {
  let kept = 0;
  let droppedCount = 0;
  const steps = draft.steps.map((step) => {
    if (!step.screenshotPlaceholder) return step;
    if (kept < maxPlaceholders) {
      kept += 1;
      return step;
    }
    droppedCount += 1;
    const { screenshotPlaceholder: _, ...rest } = step;
    return rest;
  });
  return {
    draft: { ...draft, steps },
    droppedCount,
  };
}

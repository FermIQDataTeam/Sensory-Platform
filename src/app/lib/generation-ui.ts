// Presentation only. Keep the existing GO gates and stored studies intact.
export const generationVisible = false
export const conceptSurveysVisible = false
export function visibleStep(id: string) {
  return generationVisible || (id !== 'concept' && id !== 'report')
}

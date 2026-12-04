/** Bottom tab bar geometry. The content band keeps its designed height and the system inset is ADDED below it (AUD-07). */
export const TAB_BAR_CONTENT_HEIGHT = 57;
export const TAB_BAR_PADDING_TOP = 6;
export const TAB_BAR_MIN_PADDING_BOTTOM = 7;

export function tabBarMetrics(bottomInset: number) {
  const inset = Number.isFinite(bottomInset) && bottomInset > 0 ? bottomInset : 0;
  const paddingBottom = Math.max(inset, TAB_BAR_MIN_PADDING_BOTTOM);
  return { height: TAB_BAR_CONTENT_HEIGHT + paddingBottom, paddingTop: TAB_BAR_PADDING_TOP, paddingBottom };
}

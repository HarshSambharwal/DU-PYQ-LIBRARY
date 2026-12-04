export function isGlobalBrowseCategory(category: string | null | undefined) {
  return category === "SEC" || category === "VAC" || category === "AEC" || category === "GE";
}

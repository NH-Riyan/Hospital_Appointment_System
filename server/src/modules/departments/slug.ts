/** Lowercase, trim, "&" -> "and", runs of non [a-z0-9] -> single "-", dashes trimmed. */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

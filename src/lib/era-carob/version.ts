/**
 * Version of the ERA–Carob explorer (all its views), separate from the data
 * revision in cache.ts. Bump it with every change that reaches the site and
 * add a matching entry at the top of CHANGELOG.md; the changelog page fails
 * the build when the two disagree.
 *
 * Semantic versioning, read for a data explorer:
 * - MAJOR: shared links, download columns or printed code stop working as
 *   before.
 * - MINOR: new views, controls, variables or method changes (the changelog
 *   says which numbers move).
 * - PATCH: fixes and wording that leave results unchanged.
 */
export const EXPLORER_VERSION = "1.0.1";

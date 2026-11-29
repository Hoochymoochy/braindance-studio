/**
 * Auto hashtags applied by Studio when creating clips / project captions.
 * Grow this list over time — order is preserved when appended.
 */
export const STUDIO_AUTO_TAGS = ['#BoilerRoom'] as const;

export type StudioAutoTag = (typeof STUDIO_AUTO_TAGS)[number] | string;

export function normalizeStudioTag(tag: string): string {
  const trimmed = tag.trim();
  if (!trimmed) return '';
  return trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

/** Tags for the clips.tags column (keeps leading #). */
export function studioAutoTagsForStorage(
  tags: readonly string[] = STUDIO_AUTO_TAGS
): string[] {
  return tags.map(normalizeStudioTag).filter(Boolean);
}

/** Append any missing auto tags to a caption body. */
export function appendStudioAutoTags(
  caption: string,
  tags: readonly string[] = STUDIO_AUTO_TAGS
): string {
  const body = caption.trim();
  const lower = body.toLowerCase();
  const missing = studioAutoTagsForStorage(tags).filter(
    (t) => !lower.includes(t.toLowerCase())
  );
  if (missing.length === 0) return body;
  return body ? `${body}\n\n${missing.join(' ')}` : missing.join(' ');
}

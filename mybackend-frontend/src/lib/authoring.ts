export function bookPayload(title: string, description: string, ageGroup: string, tags: string[] = [], themeId?: string) {
  return { title, description, ageGroup: ageGroup || "MIDDLE_GRADE", tags, themeId };
}

type ChapterText = { id: string; title: string; content: string };

export function hasUnsavedText(saved: ChapterText | undefined, draft: ChapterText | null) {
  return !!draft && (draft.id !== saved?.id || draft.title !== saved.title || draft.content !== saved.content);
}

// A text save can finish after a move. Only replace fields sent to the server.
export function commitText<T extends ChapterText>(chapters: T[], draft: ChapterText) {
  return chapters.map(chapter => chapter.id === draft.id
    ? { ...chapter, title: draft.title, content: draft.content }
    : chapter);
}

export function appendTranscript(content: string, transcript: string) {
  return content + (content && !/\s$/.test(content) ? " " : "") + transcript;
}

export function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  // Modern browsers can encode directly without building a second binary string.
  if ("toBase64" in bytes && typeof bytes.toBase64 === "function") {
    return bytes.toBase64() as string;
  }
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

// Deletions can leave gaps. Swap the two occupied positions without renumbering.
export function swapPositions<T extends { order: number }>(chapters: T[], from: number, to: number) {
  const next = chapters.slice();
  next[from] = { ...chapters[to], order: chapters[from].order };
  next[to] = { ...chapters[from], order: chapters[to].order };
  return next;
}

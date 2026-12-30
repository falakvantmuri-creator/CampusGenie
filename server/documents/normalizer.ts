import type { ExtractedDocument, ExtractedPage, SupportedDocumentFormat } from './types';

function stripMarkdownNoise(text: string): string {
  return text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
}

/**
 * Normalizes extracted text consistently across formats while stripping
 * unsafe control characters and untrusted RAG delimiter breakouts.
 */
export function normalizeTextContent(
  rawText: string,
  format: SupportedDocumentFormat = 'txt',
): string {
  let text = rawText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\uFEFF]/g, '')
    .replace(/<\/?retrieved_college_context_untrusted_data>/gi, '');

  if (format === 'md') {
    text = stripMarkdownNoise(text);
  }

  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeExtractedDocument(extracted: ExtractedDocument): ExtractedDocument {
  const pages: ExtractedPage[] = extracted.pages
    .map((page) => ({
      pageNumber: page.pageNumber,
      text: normalizeTextContent(page.text, extracted.format),
      ...(page.section ? { section: normalizeTextContent(page.section, 'txt') } : {}),
    }))
    .filter((page) => page.text.length > 0);

  return {
    ...extracted,
    pages,
    rawText: pages.map((p) => p.text).join('\n\n'),
  };
}

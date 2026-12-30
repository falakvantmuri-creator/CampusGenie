import { normalizeTextContent } from '../documents/normalizer';

export function extractNormalizedNoticeText(rawText: string): string {
  const withoutNoticeDelimiter = rawText.replace(
    /<\/?untrusted_ocr_notice_text>/gi,
    '',
  );
  return normalizeTextContent(withoutNoticeDelimiter, 'txt');
}

export function inspectNoticeTextMetrics(normalizedText: string): {
  unreadableMarkerCount: number;
  readableTextWithoutMarkers: string;
  readableCharCount: number;
} {
  const matches = normalizedText.match(/\[UNREADABLE\]/gi);
  const unreadableMarkerCount = matches ? matches.length : 0;
  const readableTextWithoutMarkers = normalizedText
    .replace(/\[UNREADABLE\]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    unreadableMarkerCount,
    readableTextWithoutMarkers,
    readableCharCount: readableTextWithoutMarkers.length,
  };
}

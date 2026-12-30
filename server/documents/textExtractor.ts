import {
  DocumentProcessingError,
  type DocumentExtractor,
  type ExtractedDocument,
  type ExtractedPage,
  type SupportedDocumentFormat,
  type ValidatedDocumentFile,
} from './types';

const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function splitIntoPages(rawText: string): string[] {
  // Split explicitly on form-feed (\f) page breaks when present; otherwise single page.
  return rawText.split('\f');
}

function detectMarkdownSection(pageText: string, previousSection?: string): string | undefined {
  const match = pageText.match(/^\s{0,3}#{1,3}\s+(.+?)\s*$/m);
  if (match && match[1]) {
    return match[1].trim().slice(0, 120);
  }
  return previousSection;
}

export const plainTextExtractor: DocumentExtractor = {
  supportedFormats: ['txt'],
  extract(file: ValidatedDocumentFile): ExtractedDocument {
    try {
      const rawText = utf8Decoder.decode(file.bytes);
      const rawPages = splitIntoPages(rawText);
      const pages: ExtractedPage[] = rawPages.map((text, index) => ({
        pageNumber: index + 1,
        text,
      }));

      return {
        safeFilename: file.safeFilename,
        format: file.format,
        mimeType: file.mimeType,
        pages,
        rawText,
      };
    } catch {
      throw new DocumentProcessingError(
        'EXTRACTION_FAILED',
        'Failed to decode plain text document content.',
        422,
      );
    }
  },
};

export const markdownExtractor: DocumentExtractor = {
  supportedFormats: ['md'],
  extract(file: ValidatedDocumentFile): ExtractedDocument {
    try {
      const rawText = utf8Decoder.decode(file.bytes);
      const rawPages = splitIntoPages(rawText);
      let activeSection: string | undefined;

      const pages: ExtractedPage[] = rawPages.map((text, index) => {
        activeSection = detectMarkdownSection(text, activeSection);
        return {
          pageNumber: index + 1,
          text,
          ...(activeSection ? { section: activeSection } : {}),
        };
      });

      return {
        safeFilename: file.safeFilename,
        format: file.format,
        mimeType: file.mimeType,
        pages,
        rawText,
      };
    } catch {
      throw new DocumentProcessingError(
        'EXTRACTION_FAILED',
        'Failed to decode markdown document content.',
        422,
      );
    }
  },
};

const EXTRACTOR_REGISTRY: Record<SupportedDocumentFormat, DocumentExtractor> = {
  txt: plainTextExtractor,
  md: markdownExtractor,
};

export function extractDocumentContent(file: ValidatedDocumentFile): ExtractedDocument {
  const extractor = EXTRACTOR_REGISTRY[file.format];
  if (!extractor) {
    throw new DocumentProcessingError(
      'UNSUPPORTED_FORMAT',
      `No text extractor registered for format "${file.format}".`,
    );
  }
  return extractor.extract(file);
}

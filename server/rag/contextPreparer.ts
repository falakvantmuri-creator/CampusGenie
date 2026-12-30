import { extractSourceAttribution } from './sourceAttribution';
import type { PreparedRagContext, RetrievedRagChunk } from './types';

function sanitizeUntrustedText(text: string): string {
  // Prevent untrusted document text from breaking out of XML-style context delimiters
  // and strip unsafe ASCII control characters.
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<\/?retrieved_college_context_untrusted_data>/gi, '')
    .trim();
}

/**
 * Deduplicates, bounds, and wraps retrieved chunks as untrusted reference data
 * for prompt-injection-resistant RAG grounding.
 */
export function prepareRagContext(
  chunks: RetrievedRagChunk[],
  maxContextChars: number,
): PreparedRagContext {
  const included: RetrievedRagChunk[] = [];
  const seenIds = new Set<string>();
  const blocks: string[] = [];
  let totalChars = 0;

  for (const chunk of chunks) {
    if (seenIds.has(chunk.id)) continue;
    const cleanedText = sanitizeUntrustedText(chunk.text);
    if (!cleanedText) continue;

    const entry = `[Excerpt ${included.length + 1} | ${chunk.metadata.category}]\n${cleanedText}`;
    if (totalChars + entry.length > maxContextChars) {
      if (included.length === 0) {
        const remaining = Math.max(maxContextChars - 64, 0);
        if (remaining > 0) {
          const clipped = `${cleanedText.slice(0, remaining).trimEnd()}...`;
          included.push({ ...chunk, text: clipped });
          blocks.push(`[Excerpt 1 | ${chunk.metadata.category}]\n${clipped}`);
          totalChars = blocks[0].length;
        }
      }
      break;
    }

    seenIds.add(chunk.id);
    included.push({ ...chunk, text: cleanedText });
    blocks.push(entry);
    totalChars += entry.length;
  }

  if (included.length === 0) {
    return {
      hasEvidence: false,
      contextBlock: '',
      chunks: [],
      sources: [],
      totalChars: 0,
    };
  }

  const contextBlock = [
    '<retrieved_college_context_untrusted_data>',
    blocks.join('\n\n'),
    '</retrieved_college_context_untrusted_data>',
  ].join('\n');

  return {
    hasEvidence: true,
    contextBlock,
    chunks: included,
    sources: extractSourceAttribution(included),
    totalChars,
  };
}

import {
  AlertTriangle,
  Calendar,
  Check,
  Copy,
  FileText,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Surface } from '@/src/components/ui';
import type { NoticeOcrClarity, NoticeScanResult } from '@/src/services';

export interface NoticeExtractionResultProps {
  result: NoticeScanResult;
  onAskAssistant?: () => void;
}

function getClarityBadge(clarity: NoticeOcrClarity): {
  label: string;
  variant: 'default' | 'accent' | 'muted';
} {
  if (clarity === 'clear') {
    return { label: 'Clear OCR', variant: 'accent' };
  }
  if (clarity === 'partial') {
    return { label: 'Partial Readability', variant: 'default' };
  }
  return { label: 'Unclear Scan', variant: 'muted' };
}

export function NoticeExtractionResult({
  result,
  onAskAssistant,
}: NoticeExtractionResultProps) {
  const [copied, setCopied] = useState(false);
  const clarityInfo = getClarityBadge(result.clarity);
  const interpretation = result.interpretation;

  const handleCopyText = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(result.extractedText);
        setCopied(true);
        globalThis.setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. Raw Extracted OCR Text Section */}
      <Surface className="p-[22px]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-[12px] bg-soft-lavender text-ripe-plum">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-[18px] font-bold text-luxury-purple">
                Extracted Notice Text (OCR)
              </h2>
              <p className="text-[11px] text-[rgba(50,17,61,0.7)]">
                Verbatim transcription directly from your notice image · No AI rewriting
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={clarityInfo.variant}>{clarityInfo.label}</Badge>
            <Button type="button" variant="secondary" onClick={handleCopyText}>
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy Text
                </>
              )}
            </Button>
          </div>
        </div>

        {result.ocrWarnings.length > 0 ? (
          <div
            role="status"
            className="mt-4 space-y-1.5 rounded-[13px] border border-[rgba(112,41,99,0.28)] bg-soft-lavender px-3.5 py-2.5 text-[11px] text-dark-plum"
          >
            {result.ocrWarnings.map((warning) => (
              <div key={warning} className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ripe-plum"
                  aria-hidden="true"
                />
                <span>{warning}</span>
              </div>
            ))}
          </div>
        ) : null}

        <pre className="mt-4 max-h-[280px] overflow-y-auto whitespace-pre-wrap break-words rounded-[14px] border border-[rgba(75,32,107,0.12)] bg-[rgba(242,234,244,0.5)] p-4 font-sans text-[12.5px] leading-relaxed text-dark-plum">
          {result.extractedText}
        </pre>
      </Surface>

      {/* 2. AI-Generated Interpretation Section */}
      <Surface className="p-[22px]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-[12px] bg-soft-lavender text-ripe-plum">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-[18px] font-bold text-luxury-purple">
                AI Notice Summary &amp; Key Details
              </h2>
              <p className="text-[11px] text-[rgba(50,17,61,0.7)]">
                AI-interpreted from extracted text — verify dates, venues, and instructions against the original notice.
              </p>
            </div>
          </div>

          {interpretation ? (
            <Badge
              variant={
                interpretation.confidence === 'grounded' ? 'accent' : 'default'
              }
            >
              {interpretation.confidence === 'grounded'
                ? 'Grounded in OCR'
                : 'Uncertain — Verify Notice'}
            </Badge>
          ) : null}
        </div>

        {!interpretation ? (
          <p className="mt-4 text-[12px] text-[rgba(50,17,61,0.75)]">
            Structured AI interpretation could not be generated. Please rely on the extracted notice text above.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {interpretation.warnings.length > 0 ? (
              <div
                role="status"
                className="space-y-1.5 rounded-[13px] border border-[rgba(112,41,99,0.28)] bg-soft-lavender px-3.5 py-2.5 text-[11px] text-dark-plum"
              >
                {interpretation.warnings.map((warning) => (
                  <div key={warning} className="flex items-start gap-2">
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ripe-plum"
                      aria-hidden="true"
                    />
                    <span>{warning}</span>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="rounded-[14px] bg-soft-lavender p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ripe-plum">
                Summary
              </p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-dark-plum">
                {interpretation.summary}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-[13px] border border-[rgba(75,32,107,0.12)] bg-white p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-ripe-plum">
                  Notice Title
                </p>
                <p className="mt-1 text-[12.5px] font-semibold text-dark-plum">
                  {interpretation.fields.title ?? 'Not stated in notice'}
                </p>
              </div>

              <div className="rounded-[13px] border border-[rgba(75,32,107,0.12)] bg-white p-3.5">
                <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-ripe-plum">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  Date
                </p>
                <p className="mt-1 text-[12.5px] font-semibold text-dark-plum">
                  {interpretation.fields.date ?? 'Not stated in notice'}
                </p>
              </div>

              <div className="rounded-[13px] border border-[rgba(75,32,107,0.12)] bg-white p-3.5">
                <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-ripe-plum">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  Venue
                </p>
                <p className="mt-1 text-[12.5px] font-semibold text-dark-plum">
                  {interpretation.fields.venue ?? 'Not stated in notice'}
                </p>
              </div>

              <div className="rounded-[13px] border border-[rgba(75,32,107,0.12)] bg-white p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-ripe-plum">
                  Event / Subject
                </p>
                <p className="mt-1 text-[12.5px] font-semibold text-dark-plum">
                  {interpretation.fields.eventInfo ?? 'Not stated in notice'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-[13px] border border-[rgba(75,32,107,0.12)] bg-white p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-ripe-plum">
                  Deadlines
                </p>
                {interpretation.fields.deadlines.length === 0 ? (
                  <p className="mt-1.5 text-[12px] text-[rgba(50,17,61,0.68)]">
                    No explicit deadlines stated.
                  </p>
                ) : (
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[12px] text-dark-plum">
                    {interpretation.fields.deadlines.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-[13px] border border-[rgba(75,32,107,0.12)] bg-white p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-ripe-plum">
                  Key Instructions
                </p>
                {interpretation.fields.instructions.length === 0 ? (
                  <p className="mt-1.5 text-[12px] text-[rgba(50,17,61,0.68)]">
                    No specific instructions listed.
                  </p>
                ) : (
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[12px] text-dark-plum">
                    {interpretation.fields.instructions.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {onAskAssistant ? (
              <div className="flex justify-end pt-1">
                <Button type="button" variant="secondary" onClick={onAskAssistant}>
                  Open AI Chatbot
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </Surface>
    </div>
  );
}

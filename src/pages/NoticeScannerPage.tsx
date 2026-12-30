import { AlertCircle, Camera, RefreshCw, ScanText, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  NoticeExtractionResult,
  NoticeUploadDropzone,
} from '@/src/components/notices';
import { Button, PageHeader, Surface } from '@/src/components/ui';
import {
  createSafePreviewUrl,
  normalizeNoticeScannerError,
  preprocessNoticeFile,
  revokeSafePreviewUrl,
  scanPreparedNotice,
  type NoticeScanResult,
  type NoticeScannerError,
  type PreparedNoticeImage,
} from '@/src/services';

export interface NoticeScannerPageProps {
  onNavigate?: (to: string) => void;
}

export function NoticeScannerPage({ onNavigate }: NoticeScannerPageProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [preparedImage, setPreparedImage] = useState<PreparedNoticeImage | null>(null);
  const [scanResult, setScanResult] = useState<NoticeScanResult | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<NoticeScannerError | null>(null);

  const previewRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const clearPreview = () => {
    revokeSafePreviewUrl(previewRef.current);
    previewRef.current = null;
    setPreviewUrl(null);
  };

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      revokeSafePreviewUrl(previewRef.current);
    };
  }, []);

  const handleSelectFile = async (file: File) => {
    abortRef.current?.abort();
    clearPreview();
    setSelectedFile(null);
    setPreparedImage(null);
    setScanResult(null);
    setError(null);
    setIsPreparing(true);

    const nextPreview = createSafePreviewUrl(file);
    try {
      const prepared = await preprocessNoticeFile(file, nextPreview);
      previewRef.current = nextPreview;
      setSelectedFile(file);
      setPreviewUrl(nextPreview);
      setPreparedImage(prepared);
    } catch (err: unknown) {
      revokeSafePreviewUrl(nextPreview);
      setError(normalizeNoticeScannerError(err));
    } finally {
      setIsPreparing(false);
    }
  };

  const handleScan = async () => {
    if (!preparedImage || isScanning) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    setIsScanning(true);

    try {
      const result = await scanPreparedNotice(preparedImage, {
        signal: controller.signal,
      });
      setScanResult(result);
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      setError(normalizeNoticeScannerError(err));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsScanning(false);
    }
  };

  const handleClear = () => {
    abortRef.current?.abort();
    clearPreview();
    setSelectedFile(null);
    setPreparedImage(null);
    setScanResult(null);
    setError(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notice Scanner"
        description="Upload a photo of a campus notice, exam circular, or event poster to extract verbatim text via OCR and summarize key details."
      />

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[rgba(112,41,99,0.35)] bg-white px-5 py-4 text-dark-plum shadow-[0_8px_22px_rgba(50,17,61,0.08)]"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-ripe-plum"
              aria-hidden="true"
            />
            <div>
              <p className="text-[13px] font-semibold text-luxury-purple">
                Notice Scan Issue
              </p>
              <p className="mt-0.5 text-[12px] text-[rgba(50,17,61,0.82)]">
                {error.message}
              </p>
            </div>
          </div>

          {error.retryable && preparedImage ? (
            <Button
              type="button"
              variant="secondary"
              onClick={handleScan}
              disabled={isScanning}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry Scan
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[0.95fr_1.05fr]">
        <div className="space-y-5">
          <NoticeUploadDropzone
            selectedFile={selectedFile}
            previewUrl={previewUrl}
            preparedImage={preparedImage}
            isPreparing={isPreparing}
            isScanning={isScanning}
            onSelectFile={handleSelectFile}
            onScan={handleScan}
            onClear={handleClear}
          />

          <Surface className="p-[20px]">
            <h2 className="font-display text-[16px] font-bold text-luxury-purple">
              Tips for Accurate Notice OCR
            </h2>
            <ul className="mt-3 space-y-2.5 text-[12px] text-[rgba(50,17,61,0.78)]">
              <li className="flex items-start gap-2.5">
                <Camera
                  className="mt-0.5 h-4 w-4 shrink-0 text-ripe-plum"
                  aria-hidden="true"
                />
                <span>
                  Photograph the full notice straight-on in even lighting so dates, room numbers, and signatures stay sharp.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <ScanText
                  className="mt-0.5 h-4 w-4 shrink-0 text-ripe-plum"
                  aria-hidden="true"
                />
                <span>
                  Raw OCR text is shown verbatim above the AI summary so you can verify every deadline or venue yourself.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-ripe-plum"
                  aria-hidden="true"
                />
                <span>
                  Blurry or illegible regions are marked [UNREADABLE] rather than guessed.
                </span>
              </li>
            </ul>
          </Surface>
        </div>

        <div>
          {scanResult ? (
            <NoticeExtractionResult
              result={scanResult}
              onAskAssistant={
                onNavigate ? () => onNavigate('/assistant') : undefined
              }
            />
          ) : (
            <Surface className="flex min-h-[340px] flex-col items-center justify-center p-8 text-center">
              <div className="mb-4 grid h-14 w-14 place-items-center rounded-[16px] bg-soft-lavender text-ripe-plum">
                <ScanText className="h-7 w-7" aria-hidden="true" />
              </div>
              <h2 className="font-display text-[19px] font-bold text-luxury-purple">
                Extracted Text &amp; Summary Appear Here
              </h2>
              <p className="mt-2 max-w-[380px] text-[12px] leading-relaxed text-[rgba(50,17,61,0.72)]">
                Upload a PNG, JPEG, or WebP notice photo and click <strong>Scan Notice</strong> to view the verbatim OCR transcription alongside structured dates, deadlines, and instructions.
              </p>
            </Surface>
          )}
        </div>
      </div>
    </div>
  );
}

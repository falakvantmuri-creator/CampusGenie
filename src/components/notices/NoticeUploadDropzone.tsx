import { AlertTriangle, FileImage, Loader2, ScanText, Trash2, UploadCloud } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Badge, Button, Surface } from '@/src/components/ui';
import {
  SUPPORTED_NOTICE_IMAGE_ACCEPT,
  type PreparedNoticeImage,
} from '@/src/services';
import { cn } from '@/src/utils';

export interface NoticeUploadDropzoneProps {
  selectedFile: File | null;
  previewUrl: string | null;
  preparedImage: PreparedNoticeImage | null;
  isPreparing: boolean;
  isScanning: boolean;
  onSelectFile: (file: File) => void;
  onScan: () => void;
  onClear: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function NoticeUploadDropzone({
  selectedFile,
  previewUrl,
  preparedImage,
  isPreparing,
  isScanning,
  onSelectFile,
  onScan,
  onClear,
}: NoticeUploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onSelectFile(file);
    }
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      onSelectFile(file);
    }
  };

  return (
    <Surface className="p-[22px]">
      <input
        ref={inputRef}
        type="file"
        accept={SUPPORTED_NOTICE_IMAGE_ACCEPT}
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Upload college notice image"
      />

      {!selectedFile || !previewUrl ? (
        <div
          role="region"
          aria-label="Notice image upload area"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={cn(
            'flex flex-col items-center justify-center rounded-[18px] border-2 border-dashed px-6 py-10 text-center transition-colors',
            isDragging
              ? 'border-ripe-plum bg-soft-lavender'
              : 'border-[rgba(75,32,107,0.22)] bg-[rgba(242,234,244,0.45)]',
          )}
        >
          <div className="mb-4 grid h-14 w-14 place-items-center rounded-[16px] bg-soft-lavender text-ripe-plum">
            <UploadCloud className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="font-display text-[19px] font-bold text-luxury-purple">
            Upload a College Notice Photo
          </h2>
          <p className="mt-2 max-w-[380px] text-[12px] leading-relaxed text-[rgba(50,17,61,0.75)]">
            Drag and drop a campus notice, circular, or timetable photo here, or choose a file from your device.
          </p>
          <p className="mt-2 text-[11px] font-medium text-ripe-plum">
            Supported: PNG, JPEG, WebP · Max size: 4 MB
          </p>
          <div className="mt-5">
            <Button
              type="button"
              variant="primary"
              onClick={() => inputRef.current?.click()}
              disabled={isPreparing || isScanning}
            >
              <FileImage className="h-4 w-4" aria-hidden="true" />
              Choose Notice Image
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="truncate font-display text-[17px] font-bold text-luxury-purple">
                {preparedImage?.safeFilename ?? selectedFile.name}
              </h2>
              <p className="mt-0.5 text-[11px] text-[rgba(50,17,61,0.7)]">
                {formatFileSize(selectedFile.size)}
                {preparedImage?.width && preparedImage?.height
                  ? ` · ${preparedImage.width} × ${preparedImage.height} px`
                  : ''}
              </p>
            </div>
            <Badge variant="default">
              {(preparedImage?.format ?? 'image').toUpperCase()}
            </Badge>
          </div>

          <div className="overflow-hidden rounded-[16px] border border-[rgba(75,32,107,0.12)] bg-soft-lavender p-2">
            <img
              src={previewUrl}
              alt="Preview of uploaded college notice"
              className="mx-auto max-h-[340px] w-full rounded-[12px] object-contain"
            />
          </div>

          {preparedImage?.isLowResolution ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-[13px] border border-[rgba(112,41,99,0.28)] bg-soft-lavender px-3.5 py-2.5 text-[11px] text-dark-plum"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-ripe-plum"
                aria-hidden="true"
              />
              <span>{preparedImage.qualityWarnings[0]}</span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button
              type="button"
              variant="primary"
              onClick={onScan}
              disabled={isPreparing || isScanning || !preparedImage}
            >
              {isScanning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Scanning Notice...
                </>
              ) : isPreparing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Validating Image...
                </>
              ) : (
                <>
                  <ScanText className="h-4 w-4" aria-hidden="true" />
                  Scan Notice
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="secondary"
              onClick={() => inputRef.current?.click()}
              disabled={isScanning}
            >
              Replace Image
            </Button>

            <Button
              type="button"
              variant="ghost"
              onClick={onClear}
              disabled={isScanning}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Clear
            </Button>
          </div>
        </div>
      )}
    </Surface>
  );
}

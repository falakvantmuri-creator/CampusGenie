import { Bookmark, Calendar, Clock, ExternalLink, MapPin, ShieldCheck, X } from 'lucide-react';
import { useEffect } from 'react';
import { Badge, Button, Surface } from '@/src/components/ui';
import type { CampusEvent } from '@/src/types';
import {
  formatEventCategory,
  formatEventDate,
  formatEventTimeRange,
  formatEventVenue,
  getEventSourceLabel,
  sanitizeExternalEventUrl,
} from '@/src/utils';

export interface EventDetailModalProps {
  event: CampusEvent | null;
  isSaved: boolean;
  isSaving?: boolean;
  onClose: () => void;
  onToggleSave: (eventId: string) => void;
}

export function EventDetailModal({
  event,
  isSaved,
  isSaving = false,
  onClose,
  onToggleSave,
}: EventDetailModalProps) {
  useEffect(() => {
    if (!event) return;
    const handleKeyDown = (keyboardEvent: KeyboardEvent) => {
      if (keyboardEvent.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [event, onClose]);

  if (!event) return null;

  const verifiedExternalUrl = sanitizeExternalEventUrl(event.registrationUrl);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(50,17,61,0.52)] p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-detail-title"
      onClick={(clickEvent) => {
        if (clickEvent.target === clickEvent.currentTarget) onClose();
      }}
    >
      <Surface className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[rgba(75,32,107,0.13)] pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default">{formatEventCategory(event.category)}</Badge>
              <Badge variant="accent">{event.status}</Badge>
            </div>
            <h2
              id="event-detail-title"
              className="font-display text-[22px] font-bold leading-tight text-luxury-purple"
            >
              {event.title}
            </h2>
          </div>

          <button
            type="button"
            aria-label="Close event details"
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-[rgba(75,32,107,0.14)] bg-soft-lavender text-luxury-purple hover:border-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-4 text-[13px] leading-relaxed text-[rgba(50,17,61,0.84)]">
          {event.description}
        </p>

        <dl className="mt-5 grid gap-3 rounded-[14px] border border-[rgba(75,32,107,0.12)] bg-soft-lavender/70 p-4 text-[12px] text-dark-plum">
          <div className="flex items-start gap-2.5">
            <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-ripe-plum" aria-hidden="true" />
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-[0.5px] text-luxury-purple">
                Date
              </dt>
              <dd className="mt-0.5 tabular-nums">{formatEventDate(event.startAt)}</dd>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-ripe-plum" aria-hidden="true" />
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-[0.5px] text-luxury-purple">
                Time
              </dt>
              <dd className="mt-0.5 tabular-nums">
                {formatEventTimeRange(event.startAt, event.endAt)}
              </dd>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ripe-plum" aria-hidden="true" />
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-[0.5px] text-luxury-purple">
                Location
              </dt>
              <dd className="mt-0.5">{formatEventVenue(event.venue)}</dd>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ripe-plum" aria-hidden="true" />
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-[0.5px] text-luxury-purple">
                Source Record
              </dt>
              <dd className="mt-0.5 text-[11px] text-[rgba(50,17,61,0.78)]">
                {getEventSourceLabel(event)} · Last updated{' '}
                {formatEventDate(event.updatedAt)}
              </dd>
            </div>
          </div>
        </dl>

        {!verifiedExternalUrl ? (
          <p className="mt-4 text-[11px] text-[rgba(50,17,61,0.62)]">
            No external registration link is listed in this event record.
          </p>
        ) : (
          <div className="mt-4">
            <a
              href={verifiedExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ripe-plum underline underline-offset-4 hover:text-luxury-purple focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum"
            >
              View official event link
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-[rgba(75,32,107,0.12)] pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button
            type="button"
            variant={isSaved ? 'primary' : 'secondary'}
            disabled={isSaving}
            aria-pressed={isSaved}
            onClick={() => onToggleSave(event.id)}
          >
            <Bookmark
              className="h-3.5 w-3.5"
              aria-hidden="true"
              fill={isSaved ? 'currentColor' : 'none'}
            />
            {isSaved ? 'Saved' : 'Save event'}
          </Button>
        </div>
      </Surface>
    </div>
  );
}

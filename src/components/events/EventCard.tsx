import { Bookmark, Calendar, Clock, MapPin } from 'lucide-react';
import { Badge, Button, Surface } from '@/src/components/ui';
import type { CampusEvent } from '@/src/types';
import {
  formatEventCategory,
  formatEventDate,
  formatEventTimeRange,
  formatEventVenue,
  getEventSourceLabel,
} from '@/src/utils';

export interface EventCardProps {
  event: CampusEvent;
  isSaved: boolean;
  isSaving?: boolean;
  onViewDetails: (event: CampusEvent) => void;
  onToggleSave: (eventId: string) => void;
}

export function EventCard({
  event,
  isSaved,
  isSaving = false,
  onViewDetails,
  onToggleSave,
}: EventCardProps) {
  return (
    <Surface className="flex flex-col justify-between p-5">
      <div>
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-[19px] font-bold leading-snug text-luxury-purple">
            {event.title}
          </h2>
          <Badge variant="default">{formatEventCategory(event.category)}</Badge>
        </div>

        <p className="mt-2 line-clamp-3 text-[12px] leading-relaxed text-[rgba(50,17,61,0.78)]">
          {event.description}
        </p>

        <dl className="mt-4 space-y-1.5 text-[11px] text-[rgba(50,17,61,0.75)]">
          <div className="flex items-center gap-2">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-ripe-plum" aria-hidden="true" />
            <dt className="sr-only">Date</dt>
            <dd className="tabular-nums">{formatEventDate(event.startAt)}</dd>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 shrink-0 text-ripe-plum" aria-hidden="true" />
            <dt className="sr-only">Time</dt>
            <dd className="tabular-nums">
              {formatEventTimeRange(event.startAt, event.endAt)}
            </dd>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-ripe-plum" aria-hidden="true" />
            <dt className="sr-only">Location</dt>
            <dd>{formatEventVenue(event.venue)}</dd>
          </div>
        </dl>

        <p className="mt-3 text-[10px] text-[rgba(50,17,61,0.58)]">
          Source: {getEventSourceLabel(event)}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(75,32,107,0.12)] pt-3.5">
        <Button
          type="button"
          variant="secondary"
          className="min-h-[36px] px-3.5 py-1.5 text-[11px]"
          onClick={() => onViewDetails(event)}
        >
          View details
        </Button>

        <Button
          type="button"
          variant={isSaved ? 'primary' : 'ghost'}
          disabled={isSaving}
          aria-pressed={isSaved}
          className="min-h-[36px] px-3.5 py-1.5 text-[11px]"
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
  );
}

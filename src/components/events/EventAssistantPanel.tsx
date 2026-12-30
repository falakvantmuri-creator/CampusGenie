import { Send, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge, Button, Surface } from '@/src/components/ui';
import type { EventAssistantAnswer } from '@/src/services';
import { normalizeError } from '@/src/utils';

export interface EventAssistantPanelProps {
  activeCategory: string;
  activeSearch: string;
  activeFromDate: string;
  activeToDate: string;
  onAsk: (question: string) => Promise<EventAssistantAnswer>;
}

const SAMPLE_QUESTIONS = [
  'Which events are scheduled in January?',
  'Summarise the career events available right now.',
] as const;

export function EventAssistantPanel({
  activeCategory,
  activeSearch,
  activeFromDate,
  activeToDate,
  onAsk,
}: EventAssistantPanelProps) {
  const [question, setQuestion] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EventAssistantAnswer | null>(null);

  const runQuery = async (prompt: string) => {
    const trimmed = prompt.trim();
    if (!trimmed) {
      setError('Please enter a question about campus events.');
      return;
    }

    setError(null);
    setIsLoading(true);
    try {
      const answer = await onAsk(trimmed);
      setResult(answer);
    } catch (err: unknown) {
      setError(normalizeError(err).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runQuery(question);
  };

  const filterSummary = [
    activeCategory !== 'All' && activeCategory !== 'Saved'
      ? `Category: ${activeCategory}`
      : null,
    activeSearch.trim() ? `Search: "${activeSearch.trim()}"` : null,
    activeFromDate ? `From: ${activeFromDate}` : null,
    activeToDate ? `To: ${activeToDate}` : null,
  ].filter(Boolean);

  return (
    <Surface className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-[19px] font-bold text-luxury-purple">
            <Sparkles className="h-4 w-4 text-ripe-plum" aria-hidden="true" />
            Ask about campus events
          </h2>
          <p className="mt-1 text-[12px] text-[rgba(50,17,61,0.72)]">
            Answers are strictly grounded in your college&apos;s verified event records.
          </p>
        </div>
        {filterSummary.length > 0 ? (
          <Badge variant="accent">Using active filters</Badge>
        ) : null}
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-4 flex flex-col gap-2.5 sm:flex-row">
        <label htmlFor="events-assistant-input" className="sr-only">
          Ask a question about college events
        </label>
        <input
          id="events-assistant-input"
          type="text"
          value={question}
          maxLength={500}
          disabled={isLoading}
          onChange={(event) => {
            setQuestion(event.target.value);
            if (error) setError(null);
          }}
          placeholder="Ask about upcoming dates, venues, or event summaries..."
          className="flex-1 rounded-[12px] border border-[rgba(75,32,107,0.16)] bg-soft-lavender px-3.5 py-2.5 text-[12px] text-dark-plum placeholder:text-[rgba(50,17,61,0.5)] focus:border-ripe-plum focus:outline-none focus:ring-2 focus:ring-[rgba(112,41,99,0.2)] disabled:opacity-60"
        />
        <Button type="submit" disabled={isLoading}>
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          {isLoading ? 'Checking…' : 'Ask'}
        </Button>
      </form>

      <div className="mt-2.5 flex flex-wrap gap-2">
        {SAMPLE_QUESTIONS.map((sample) => (
          <button
            key={sample}
            type="button"
            disabled={isLoading}
            onClick={() => {
              setQuestion(sample);
              void runQuery(sample);
            }}
            className="rounded-[9px] border border-[rgba(75,32,107,0.14)] bg-soft-lavender/70 px-2.5 py-1 text-[10px] font-medium text-luxury-purple hover:border-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum disabled:opacity-50"
          >
            {sample}
          </button>
        ))}
      </div>

      {error ? (
        <p
          role="alert"
          className="mt-3 rounded-[10px] border border-ripe-plum bg-soft-lavender px-3.5 py-2 text-[11px] font-medium text-ripe-plum"
        >
          {error}
        </p>
      ) : null}

      {result ? (
        <div
          aria-live="polite"
          className="mt-4 space-y-2.5 rounded-[13px] border border-[rgba(75,32,107,0.14)] bg-soft-lavender/80 p-4"
        >
          <p className="text-[12px] leading-relaxed text-dark-plum">
            {result.answerText}
          </p>
          {result.sources.length > 0 ? (
            <div className="border-t border-[rgba(75,32,107,0.12)] pt-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.5px] text-luxury-purple">
                Verified event sources
              </p>
              <ul className="mt-1 space-y-0.5 text-[10px] text-[rgba(50,17,61,0.72)]">
                {result.sources.map((src) => (
                  <li key={src.eventId}>
                    {src.title} — {src.sourceLabel}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </Surface>
  );
}

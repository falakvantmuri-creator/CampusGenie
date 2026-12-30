export const DEFAULT_CHAT_SUGGESTIONS = [
  'Explain a difficult academic topic in simple words',
  'Create a personalised study plan for my exams',
  'Answer questions from my college documents',
  'What college events are coming up?',
  'Explain DBMS normalization with an example',
  'Translate this explanation into my preferred language',
] as const;

export interface ChatWelcomeStateProps {
  suggestions?: readonly string[];
  disabled?: boolean;
  onSelectSuggestion: (prompt: string) => void;
}

export function ChatWelcomeState({
  suggestions = DEFAULT_CHAT_SUGGESTIONS,
  disabled = false,
  onSelectSuggestion,
}: ChatWelcomeStateProps) {
  return (
    <div className="mx-auto my-6 max-w-[540px] text-center">
      <div aria-hidden="true" className="text-[32px] text-ripe-plum">
        ✦
      </div>
      <h2 className="my-2.5 font-display text-[29px] font-bold leading-tight text-luxury-purple">
        How can I help you today?
      </h2>
      <p className="text-[12px] leading-[1.8] text-[rgba(50,17,61,0.68)]">
        One chat for academics, college information, study planning and campus
        events. Choose a prompt below or ask anything.
      </p>

      <div
        role="group"
        aria-label="Suggested prompts"
        className="mt-6 grid grid-cols-1 gap-[9px] sm:grid-cols-2"
      >
        {suggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            disabled={disabled}
            onClick={() => onSelectSuggestion(suggestion)}
            className="rounded-[12px] border border-[rgba(75,32,107,0.14)] bg-soft-lavender p-3 text-left text-[11px] font-medium text-dark-plum transition-[transform,border-color,background-color] duration-150 hover:-translate-y-0.5 hover:border-ripe-plum hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:translate-y-0"
          >
            {suggestion}
          </button>
        ))}
      </div>
    </div>
  );
}

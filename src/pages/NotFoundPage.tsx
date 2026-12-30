import { Button, Surface } from '@/src/components/ui';

export interface NotFoundPageProps {
  onNavigate: (to: string) => void;
}

export function NotFoundPage({ onNavigate }: NotFoundPageProps) {
  return (
    <Surface className="mx-auto max-w-lg p-10 text-center">
      <p className="text-[11px] font-semibold uppercase tracking-[2px] text-ripe-plum">
        404
      </p>
      <h1 className="mt-2 font-display text-[29px] font-bold text-luxury-purple">
        Page not found
      </h1>
      <p className="mt-2 text-[12px] leading-relaxed text-[rgba(50,17,61,0.68)]">
        The route you requested does not exist in CampusGenie.
      </p>
      <Button className="mt-6" onClick={() => onNavigate('/')}>
        Back to AI Chatbot
      </Button>
    </Surface>
  );
}

import { ChatWorkspace } from '@/src/components/chat/ChatWorkspace';

export interface HomePageProps {
  onNavigate: (to: string) => void;
}

export function HomePage({ onNavigate }: HomePageProps) {
  return <ChatWorkspace onNavigate={onNavigate} />;
}

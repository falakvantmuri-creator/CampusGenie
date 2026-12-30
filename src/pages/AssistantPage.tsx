import { ChatWorkspace } from '@/src/components/chat/ChatWorkspace';

export interface AssistantPageProps {
  onNavigate: (to: string) => void;
}

export function AssistantPage({ onNavigate }: AssistantPageProps) {
  return <ChatWorkspace onNavigate={onNavigate} />;
}

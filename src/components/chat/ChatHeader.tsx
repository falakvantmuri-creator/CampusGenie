import { Check, Globe, PanelLeft, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatShortDate, SUPPORTED_LANGUAGE_OPTIONS } from '@/src/utils';

export interface ChatHeaderProps {
  title: string;
  conversationId?: string | null;
  updatedAt?: string | null;
  subtitle?: string;
  hasMessages: boolean;
  isBusy?: boolean;
  preferredLanguage?: string;
  onLanguageChange?: (language: string) => void;
  onRenameConversation?: (nextTitle: string) => Promise<boolean>;
  onDeleteConversation?: () => Promise<boolean>;
  onOpenSidebar: () => void;
  onNewChat: () => void;
  onClearChat: () => void;
}

export function ChatHeader({
  title,
  conversationId = null,
  updatedAt = null,
  subtitle = 'Your smart campus companion',
  hasMessages,
  isBusy = false,
  preferredLanguage = 'en',
  onLanguageChange,
  onRenameConversation,
  onDeleteConversation,
  onOpenSidebar,
  onNewChat,
  onClearChat,
}: ChatHeaderProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(title);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    setDraftTitle(title);
    setIsEditing(false);
    setConfirmingDelete(false);
  }, [conversationId, title]);

  const handleRenameSubmit = async () => {
    if (!onRenameConversation) return;
    const ok = await onRenameConversation(draftTitle);
    if (ok) {
      setIsEditing(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!onDeleteConversation) return;
    const ok = await onDeleteConversation();
    if (ok) {
      setConfirmingDelete(false);
    }
  };

  const formattedUpdatedAt = updatedAt ? formatShortDate(updatedAt) : null;

  return (
    <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[rgba(75,32,107,0.13)] px-4 py-[15px] sm:flex-nowrap sm:px-[22px] sm:py-[17px]">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label="Open conversations and tools sidebar"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-[rgba(75,32,107,0.14)] bg-soft-lavender text-luxury-purple transition-colors hover:border-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum md:hidden"
        >
          <PanelLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="min-w-0 flex-1">
          {isEditing && conversationId ? (
            <form
              className="flex items-center gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                void handleRenameSubmit();
              }}
            >
              <label htmlFor="rename-conversation-input" className="sr-only">
                Rename conversation
              </label>
              <input
                id="rename-conversation-input"
                type="text"
                value={draftTitle}
                maxLength={120}
                disabled={isBusy}
                onChange={(event) => setDraftTitle(event.target.value)}
                className="min-w-0 flex-1 rounded-[8px] border border-ripe-plum bg-white px-2.5 py-1 text-[11px] font-medium text-dark-plum focus:outline-none focus:ring-2 focus:ring-ripe-plum"
                autoFocus
              />
              <button
                type="submit"
                disabled={isBusy || !draftTitle.trim()}
                aria-label="Save conversation title"
                className="grid h-7 w-7 shrink-0 place-items-center rounded-[8px] bg-luxury-purple text-white hover:bg-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setDraftTitle(title);
                  setIsEditing(false);
                }}
                aria-label="Cancel rename"
                className="grid h-7 w-7 shrink-0 place-items-center rounded-[8px] border border-[rgba(75,32,107,0.2)] bg-soft-lavender text-luxury-purple hover:border-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          ) : (
            <div className="flex min-w-0 items-center gap-1.5">
              <h2 className="truncate text-[12px] font-semibold text-dark-plum">
                {title}
              </h2>
              {conversationId && onRenameConversation ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setIsEditing(true)}
                  aria-label="Rename conversation"
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-luxury-purple opacity-75 transition-opacity hover:bg-soft-lavender hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum disabled:opacity-40"
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          )}

          <p className="mt-0.5 truncate text-[10px] text-[rgba(50,17,61,0.65)]">
            {conversationId ? (
              <>
                <span className="font-medium text-luxury-purple">
                  ID: {conversationId}
                </span>
                {formattedUpdatedAt && updatedAt ? (
                  <>
                    <span aria-hidden="true"> &middot; </span>
                    <time dateTime={updatedAt}>Updated {formattedUpdatedAt}</time>
                  </>
                ) : null}
              </>
            ) : (
              <>
                <span aria-hidden="true">✦</span> &nbsp;{subtitle}
              </>
            )}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {onLanguageChange ? (
          <div className="inline-flex items-center gap-1 rounded-[9px] border border-[rgba(75,32,107,0.14)] bg-soft-lavender px-2 py-[4px]">
            <Globe className="h-3 w-3 shrink-0 text-luxury-purple" aria-hidden="true" />
            <label htmlFor="chat-language-select" className="sr-only">
              Response language
            </label>
            <select
              id="chat-language-select"
              value={preferredLanguage}
              disabled={isBusy}
              onChange={(event) => onLanguageChange(event.target.value)}
              className="bg-transparent text-[10px] font-medium text-luxury-purple focus:outline-none disabled:opacity-50"
            >
              {SUPPORTED_LANGUAGE_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.nativeLabel}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <button
          type="button"
          onClick={onNewChat}
          disabled={isBusy}
          aria-label="Start new conversation"
          className="inline-flex items-center gap-1 rounded-[9px] border border-[rgba(75,32,107,0.14)] bg-soft-lavender px-2.5 py-[7px] text-[10px] font-medium text-luxury-purple transition-colors hover:border-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum disabled:opacity-50 md:hidden"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          <span>New</span>
        </button>

        {conversationId && onDeleteConversation ? (
          confirmingDelete ? (
            <div className="inline-flex items-center gap-1 rounded-[9px] border border-ripe-plum bg-soft-lavender px-2 py-[4px]">
              <span className="text-[10px] font-medium text-dark-plum">
                Delete?
              </span>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleDeleteConfirm()}
                className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-white bg-ripe-plum hover:bg-dark-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum disabled:opacity-50"
              >
                Confirm
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmingDelete(false)}
                className="rounded px-1 py-0.5 text-[10px] font-medium text-luxury-purple hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              disabled={isBusy}
              aria-label="Delete conversation"
              className="inline-flex items-center gap-1 rounded-[9px] border border-[rgba(75,32,107,0.14)] bg-soft-lavender px-2.5 py-[7px] text-[10px] font-medium text-ripe-plum transition-colors hover:border-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          )
        ) : (
          <button
            type="button"
            onClick={onClearChat}
            disabled={isBusy || !hasMessages}
            aria-label="Clear current conversation view"
            className="inline-flex items-center gap-1 rounded-[9px] border border-[rgba(75,32,107,0.14)] bg-soft-lavender px-2.5 py-[7px] text-[10px] font-medium text-luxury-purple transition-colors hover:border-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            <span>Clear chat</span>
          </button>
        )}
      </div>
    </header>
  );
}

import { useState } from 'react';
import { Button, Surface } from '@/src/components/ui';

export interface AccountActionsCardProps {
  isBusy: boolean;
  deletionRequested: boolean;
  onSignOut: () => void;
  onRequestDeletion: () => Promise<void> | void;
}

export function AccountActionsCard({
  isBusy,
  deletionRequested,
  onSignOut,
  onRequestDeletion,
}: AccountActionsCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  return (
    <Surface className="p-6">
      <div className="border-b border-[rgba(75,32,107,0.13)] pb-3">
        <h2 className="font-display text-[18px] font-bold text-luxury-purple">
          Account Actions
        </h2>
        <p className="mt-1 text-[11px] text-[rgba(50,17,61,0.68)]">
          Sign out of this session or submit a mock account deletion request.
          No live database records are deleted in this stage.
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          disabled={isBusy}
          onClick={onSignOut}
        >
          Sign out
        </Button>

        {!deletionRequested && !confirmingDelete ? (
          <Button
            type="button"
            variant="ghost"
            disabled={isBusy}
            onClick={() => setConfirmingDelete(true)}
            className="text-ripe-plum hover:bg-soft-lavender"
          >
            Request account deletion
          </Button>
        ) : null}
      </div>

      {confirmingDelete && !deletionRequested ? (
        <div
          role="region"
          aria-label="Confirm account deletion request"
          className="mt-4 rounded-[12px] border border-ripe-plum bg-soft-lavender p-4"
        >
          <p className="text-[12px] font-medium text-dark-plum">
            Are you sure you want to submit an account deletion request for your
            student account?
          </p>
          <p className="mt-1 text-[11px] text-[rgba(50,17,61,0.72)]">
            This records the request in mock session state only and signs you out.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="primary"
              disabled={isBusy}
              onClick={() => {
                setConfirmingDelete(false);
                void onRequestDeletion();
              }}
            >
              Confirm deletion request
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={isBusy}
              onClick={() => setConfirmingDelete(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {deletionRequested ? (
        <p
          role="status"
          className="mt-4 rounded-[10px] border border-[rgba(112,41,99,0.28)] bg-soft-lavender px-3.5 py-2.5 text-[11px] text-dark-plum"
        >
          Your account deletion request has been recorded in mock mode.
        </p>
      ) : null}
    </Surface>
  );
}

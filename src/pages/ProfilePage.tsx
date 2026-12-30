import { useCallback, useState } from 'react';
import {
  AccountActionsCard,
  ProfileEditForm,
  ProfileSummaryCard,
} from '@/src/components/profile';
import { ErrorState, LoadingState, PageHeader } from '@/src/components/ui';
import { useAppState } from '@/src/context/AppContext';
import { useAuth } from '@/src/context/AuthContext';
import { profileService } from '@/src/services';
import { normalizeError, type ProfileFormValues } from '@/src/utils';

export function ProfilePage() {
  const { user, profile, session, isLoading, logout, refreshProfile } = useAuth();
  const { showToast, setPreferredLanguage: setAppLanguage } = useAppState();
  const authToken = session?.sessionToken;

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletionRequested, setDeletionRequested] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const handleSave = useCallback(
    async (values: ProfileFormValues) => {
      if (!user) return;
      setSaving(true);
      setServerError(null);
      try {
        await profileService.updateProfile(
          {
            fullName: values.fullName,
            profileImageUrl: values.profileImageUrl || undefined,
            preferredLanguage: values.preferredLanguage,
          },
          user.id,
          authToken ? { authToken } : undefined,
        );
        setAppLanguage(values.preferredLanguage);
        await refreshProfile();
        showToast('Profile and preferences saved.');
      } catch (err: unknown) {
        setServerError(normalizeError(err).message);
      } finally {
        setSaving(false);
      }
    },
    [user, authToken, setAppLanguage, refreshProfile, showToast],
  );

  const handleSignOut = useCallback(() => {
    void logout().then(() => showToast('Signed out of your student session.'));
  }, [logout, showToast]);

  const handleRequestDeletion = useCallback(async () => {
    if (!user) return;
    setDeleting(true);
    setServerError(null);
    try {
      const result = await profileService.requestAccountDeletion(
        user.id,
        authToken ? { authToken } : undefined,
      );
      setDeletionRequested(true);
      showToast(result.message);
      await logout();
    } catch (err: unknown) {
      setServerError(normalizeError(err).message);
    } finally {
      setDeleting(false);
    }
  }, [user, authToken, logout, showToast]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Profile"
        description="Manage your documented student details and preferences. College and academic fields are intentionally excluded."
      />

      {isLoading && !user ? (
        <LoadingState rows={3} />
      ) : !user ? (
        <ErrorState
          message="Please sign in with your student account to view and manage your profile."
        />
      ) : (
        <div className="max-w-3xl space-y-5">
          <ProfileSummaryCard user={user} profile={profile} />

          <ProfileEditForm
            profile={profile}
            isSaving={saving}
            serverError={serverError}
            onSubmit={handleSave}
          />

          <AccountActionsCard
            isBusy={saving || deleting}
            deletionRequested={deletionRequested}
            onSignOut={handleSignOut}
            onRequestDeletion={handleRequestDeletion}
          />
        </div>
      )}
    </div>
  );
}

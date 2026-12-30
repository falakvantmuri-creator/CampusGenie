import { Badge, Surface } from '@/src/components/ui';
import type { StudentProfile, UserRecord } from '@/src/types';
import {
  formatShortDate,
  getLanguageLabel,
  getStudentInitials,
  sanitizeAvatarUrl,
} from '@/src/utils';

export interface ProfileSummaryCardProps {
  user: UserRecord;
  profile: StudentProfile | null;
}

export function ProfileSummaryCard({ user, profile }: ProfileSummaryCardProps) {
  const displayName = profile?.fullName?.trim() || 'Student';
  const avatarUrl = sanitizeAvatarUrl(profile?.profileImageUrl);
  const initials = getStudentInitials(displayName);
  const languageLabel = getLanguageLabel(profile?.preferredLanguage ?? 'en');
  const providerLabel =
    user.authProvider === 'google' ? 'Google sign-in' : 'Email & password';

  return (
    <Surface className="p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={`${displayName} profile picture`}
              className="h-14 w-14 shrink-0 rounded-[16px] border border-[rgba(75,32,107,0.16)] object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div
              aria-hidden="true"
              className="grid h-14 w-14 shrink-0 place-items-center rounded-[16px] bg-luxury-purple font-display text-[20px] font-bold text-white"
            >
              {initials}
            </div>
          )}

          <div className="min-w-0">
            <h2 className="truncate font-display text-[21px] font-bold text-luxury-purple">
              {displayName}
            </h2>
            <p className="truncate text-[12px] text-[rgba(50,17,61,0.72)]">
              {user.email}
            </p>
            <p className="mt-1 text-[10px] text-[rgba(50,17,61,0.62)]">
              {providerLabel} · Preferred language: {languageLabel}
              {profile?.updatedAt
                ? ` · Updated ${formatShortDate(profile.updatedAt)}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Badge variant="default">Student</Badge>
          {user.accountStatus === 'deletion_pending' ? (
            <Badge variant="accent">Deletion pending</Badge>
          ) : null}
        </div>
      </div>
    </Surface>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import { Button, Input, Surface } from '@/src/components/ui';
import type { StudentProfile } from '@/src/types';
import {
  SUPPORTED_LANGUAGE_OPTIONS,
  validateProfileForm,
  type ProfileFormValues,
} from '@/src/utils';

export interface ProfileEditFormProps {
  profile: StudentProfile | null;
  isSaving: boolean;
  serverError: string | null;
  onSubmit: (values: ProfileFormValues) => Promise<void> | void;
}

export function ProfileEditForm({
  profile,
  isSaving,
  serverError,
  onSubmit,
}: ProfileEditFormProps) {
  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [profileImageUrl, setProfileImageUrl] = useState(
    profile?.profileImageUrl ?? '',
  );
  const [preferredLanguage, setPreferredLanguage] = useState(
    profile?.preferredLanguage ?? 'en',
  );
  const [errors, setErrors] = useState<
    Partial<Record<keyof ProfileFormValues, string>>
  >({});

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
      setProfileImageUrl(profile.profileImageUrl ?? '');
      setPreferredLanguage(profile.preferredLanguage ?? 'en');
    }
  }, [profile]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = validateProfileForm({
      fullName,
      profileImageUrl,
      preferredLanguage,
    });
    setErrors(result.errors);
    if (!result.valid) return;

    void onSubmit({
      fullName: fullName.trim(),
      profileImageUrl: profileImageUrl.trim(),
      preferredLanguage,
    });
  };

  return (
    <Surface className="p-6">
      <div className="border-b border-[rgba(75,32,107,0.13)] pb-4">
        <h2 className="font-display text-[19px] font-bold text-luxury-purple">
          Profile & Preferences
        </h2>
        <p className="mt-1 text-[11px] text-[rgba(50,17,61,0.68)]">
          Update your name, optional profile picture URL, and preferred language
          used across Chatbot and Study Planner interactions.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="mt-5 space-y-4"
      >
        <div className="space-y-1.5">
          <label
            htmlFor="profile-name"
            className="block text-[11px] font-semibold text-dark-plum"
          >
            Full name <span className="text-ripe-plum">*</span>
          </label>
          <Input
            id="profile-name"
            value={fullName}
            disabled={isSaving}
            onChange={(event) => {
              setFullName(event.target.value);
              if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: undefined }));
            }}
            aria-invalid={Boolean(errors.fullName)}
            aria-describedby={errors.fullName ? 'profile-name-error' : undefined}
          />
          {errors.fullName ? (
            <p
              id="profile-name-error"
              role="alert"
              className="text-[10px] font-medium text-ripe-plum"
            >
              {errors.fullName}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="profile-avatar-url"
            className="block text-[11px] font-semibold text-dark-plum"
          >
            Profile picture URL{' '}
            <span className="font-normal text-[rgba(50,17,61,0.58)]">(optional, HTTPS)</span>
          </label>
          <Input
            id="profile-avatar-url"
            type="url"
            value={profileImageUrl}
            disabled={isSaving}
            placeholder="https://example.com/avatar.jpg"
            onChange={(event) => {
              setProfileImageUrl(event.target.value);
              if (errors.profileImageUrl) {
                setErrors((prev) => ({ ...prev, profileImageUrl: undefined }));
              }
            }}
            aria-invalid={Boolean(errors.profileImageUrl)}
            aria-describedby={
              errors.profileImageUrl ? 'profile-avatar-error' : undefined
            }
          />
          {errors.profileImageUrl ? (
            <p
              id="profile-avatar-error"
              role="alert"
              className="text-[10px] font-medium text-ripe-plum"
            >
              {errors.profileImageUrl}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="profile-language"
            className="block text-[11px] font-semibold text-dark-plum"
          >
            Preferred language
          </label>
          <select
            id="profile-language"
            value={preferredLanguage}
            disabled={isSaving}
            onChange={(event) => {
              setPreferredLanguage(event.target.value);
              if (errors.preferredLanguage) {
                setErrors((prev) => ({ ...prev, preferredLanguage: undefined }));
              }
            }}
            aria-invalid={Boolean(errors.preferredLanguage)}
            aria-describedby={
              errors.preferredLanguage ? 'profile-language-error' : 'profile-language-hint'
            }
            className="min-h-[42px] w-full rounded-[11px] border border-[rgba(75,32,107,0.16)] bg-white px-3.5 py-2.5 text-[12px] text-dark-plum focus:border-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum/25 disabled:opacity-60"
          >
            {SUPPORTED_LANGUAGE_OPTIONS.map((option) => (
              <option key={option.code} value={option.code}>
                {option.label === option.nativeLabel
                  ? option.label
                  : `${option.label} (${option.nativeLabel})`}
              </option>
            ))}
          </select>
          <p
            id="profile-language-hint"
            className="text-[10px] text-[rgba(50,17,61,0.62)]"
          >
            Messages written in English, Hindi, or Kannada are also detected automatically.
          </p>
          {errors.preferredLanguage ? (
            <p
              id="profile-language-error"
              role="alert"
              className="text-[10px] font-medium text-ripe-plum"
            >
              {errors.preferredLanguage}
            </p>
          ) : null}
        </div>

        {serverError ? (
          <p
            role="alert"
            className="rounded-[10px] border border-ripe-plum bg-soft-lavender px-3.5 py-2.5 text-[11px] font-medium text-ripe-plum"
          >
            {serverError}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <Button type="submit" disabled={isSaving}>
            {isSaving ? 'Saving changes…' : 'Save changes'}
          </Button>
        </div>
      </form>
    </Surface>
  );
}

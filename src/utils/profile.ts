import { isSupportedLanguage } from './language';
import { validateFullName } from './validation';

export function validateProfileImageUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.length > 512) {
    return 'Profile picture URL must be 512 characters or fewer.';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return 'Profile picture URL must start with https://.';
    }
    return null;
  } catch {
    return 'Enter a valid HTTPS URL for your profile picture.';
  }
}

export function sanitizeAvatarUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function getStudentInitials(fullName?: string | null): string {
  if (!fullName || !fullName.trim()) return 'S';
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export interface ProfileFormValues {
  fullName: string;
  profileImageUrl: string;
  preferredLanguage: string;
}

export interface ProfileFormValidation {
  valid: boolean;
  errors: Partial<Record<keyof ProfileFormValues, string>>;
}

export function validateProfileForm(
  values: ProfileFormValues,
): ProfileFormValidation {
  const errors: Partial<Record<keyof ProfileFormValues, string>> = {};
  const nameError = validateFullName(values.fullName);
  if (nameError) errors.fullName = nameError;

  const imageError = validateProfileImageUrl(values.profileImageUrl);
  if (imageError) errors.profileImageUrl = imageError;

  if (!isSupportedLanguage(values.preferredLanguage)) {
    errors.preferredLanguage =
      'Select a supported language: English, Hindi, or Kannada.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

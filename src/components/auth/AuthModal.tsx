import { Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button, Input, Modal } from '@/src/components/ui';
import { appConfig } from '@/src/config/app.config';
import { useAuth } from '@/src/context/AuthContext';
import { useFormValidation } from '@/src/hooks';
import {
  validateEmail,
  validateLoginForm,
  validateRegistrationForm,
} from '@/src/utils';

export type AuthModalMode = 'login' | 'signup' | 'recover';

export interface AuthModalProps {
  open: boolean;
  mode: AuthModalMode;
  onModeChange: (mode: AuthModalMode) => void;
  onClose: () => void;
  onNotify: (message: string) => void;
}

const INITIAL_FORM_VALUES = {
  fullName: '',
  email: '',
  password: '',
};

/**
 * Student-only authentication modal (login, registration, password recovery).
 * Strictly enforces PRD §3.1: essential fields only (no role, college,
 * department, semester, or academic year fields).
 */
export function AuthModal({
  open,
  mode,
  onModeChange,
  onClose,
  onNotify,
}: AuthModalProps) {
  const {
    login,
    register,
    requestPasswordRecovery,
    isLoading,
    error: authError,
    clearError,
  } = useAuth();
  const [showPassword, setShowPassword] = useState(false);

  const isSignup = mode === 'signup';
  const isRecover = mode === 'recover';

  const { values, errors, setField, validate, reset } = useFormValidation(
    INITIAL_FORM_VALUES,
    (formValues) => {
      if (isRecover) {
        const emailError = validateEmail(formValues.email);
        return emailError
          ? { valid: false, errors: { email: emailError } }
          : { valid: true, errors: {} };
      }
      return isSignup
        ? validateRegistrationForm(formValues)
        : validateLoginForm(formValues);
    },
  );

  const handleClose = () => {
    reset();
    setShowPassword(false);
    clearError();
    onClose();
  };

  const handleSwitchMode = (nextMode: AuthModalMode) => {
    reset({ fullName: '', email: values.email, password: '' });
    setShowPassword(false);
    clearError();
    onModeChange(nextMode);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearError();
    if (!validate()) return;

    if (isRecover) {
      const msg = await requestPasswordRecovery(values.email);
      if (msg) {
        onNotify(msg);
        handleClose();
      }
      return;
    }

    const ok = isSignup
      ? await register({
          fullName: values.fullName,
          email: values.email,
          password: values.password,
        })
      : await login({
          email: values.email,
          password: values.password,
        });

    if (ok) {
      const isApi = appConfig.dataSourceMode === 'api';
      onNotify(
        isSignup
          ? isApi
            ? 'Student account created. Welcome to CampusGenie.'
            : 'Account created in preview session.'
          : isApi
            ? 'Signed in to your student account.'
            : 'Signed in to preview student session.',
      );
      handleClose();
    }
  };

  const title = isRecover
    ? 'Reset password'
    : isSignup
      ? 'Create your account'
      : 'Welcome back';
  const description = isRecover
    ? 'Enter your email address to request recovery guidance.'
    : isSignup
      ? 'Join CampusGenie using essential details only.'
      : 'Sign in to continue to your campus workspace.';

  return (
    <Modal open={open} onClose={handleClose} title={title} description={description}>
      {authError ? (
        <div
          role="alert"
          className="mb-3.5 rounded-[11px] border border-ripe-plum/40 bg-ripe-plum/10 px-3.5 py-2.5 text-[11px] font-medium text-dark-plum"
        >
          {authError}
        </div>
      ) : null}

      <form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-3.5">
        {isSignup ? (
          <div>
            <label
              htmlFor="auth-full-name"
              className="mb-1.5 block text-[11px] font-semibold text-dark-plum"
            >
              Full name
            </label>
            <Input
              id="auth-full-name"
              autoComplete="name"
              value={values.fullName}
              onChange={(event) => setField('fullName', event.target.value)}
              placeholder="Your full name"
              disabled={isLoading}
              aria-invalid={Boolean(errors.fullName)}
              aria-describedby={errors.fullName ? 'auth-full-name-error' : undefined}
            />
            {errors.fullName ? (
              <p
                id="auth-full-name-error"
                role="alert"
                className="mt-1 text-[10px] font-medium text-ripe-plum"
              >
                {errors.fullName}
              </p>
            ) : null}
          </div>
        ) : null}

        <div>
          <label
            htmlFor="auth-email"
            className="mb-1.5 block text-[11px] font-semibold text-dark-plum"
          >
            Email address
          </label>
          <Input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={values.email}
            onChange={(event) => setField('email', event.target.value)}
            placeholder="student@campus.edu"
            disabled={isLoading}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'auth-email-error' : undefined}
          />
          {errors.email ? (
            <p
              id="auth-email-error"
              role="alert"
              className="mt-1 text-[10px] font-medium text-ripe-plum"
            >
              {errors.email}
            </p>
          ) : null}
        </div>

        {!isRecover ? (
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="auth-password"
                className="block text-[11px] font-semibold text-dark-plum"
              >
                Password
              </label>
              {!isSignup ? (
                <button
                  type="button"
                  onClick={() => handleSwitchMode('recover')}
                  className="text-[10px] font-semibold text-ripe-plum hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum rounded"
                >
                  Forgot password?
                </button>
              ) : null}
            </div>
            <div className="relative">
              <Input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                value={values.password}
                onChange={(event) => setField('password', event.target.value)}
                placeholder="Enter your password"
                disabled={isLoading}
                className="pr-10"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'auth-password-error' : undefined}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[rgba(50,17,61,0.68)] hover:bg-soft-lavender hover:text-luxury-purple focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {errors.password ? (
              <p
                id="auth-password-error"
                role="alert"
                className="mt-1 text-[10px] font-medium text-ripe-plum"
              >
                {errors.password}
              </p>
            ) : null}
          </div>
        ) : null}

        <Button type="submit" variant="primary" disabled={isLoading} className="mt-2 w-full">
          {isLoading
            ? isRecover
              ? 'Sending...'
              : isSignup
                ? 'Creating account...'
                : 'Signing in...'
            : isRecover
              ? 'Send recovery request'
              : isSignup
                ? 'Create account'
                : 'Login'}
        </Button>

        {!isRecover ? (
          <Button
            type="button"
            variant="secondary"
            disabled={isLoading}
            className="w-full"
            onClick={() =>
              onNotify('Google sign-in requires backend OAuth configuration.')
            }
          >
            Continue with Google
          </Button>
        ) : null}
      </form>

      <p className="mt-4 text-center text-[11px] text-[rgba(50,17,61,0.68)]">
        {isRecover ? (
          <>
            Remembered your password?{' '}
            <button
              type="button"
              onClick={() => handleSwitchMode('login')}
              className="font-bold text-ripe-plum hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum rounded"
            >
              Back to login
            </button>
          </>
        ) : isSignup ? (
          <>
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => handleSwitchMode('login')}
              className="font-bold text-ripe-plum hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum rounded"
            >
              Login
            </button>
          </>
        ) : (
          <>
            New to CampusGenie?{' '}
            <button
              type="button"
              onClick={() => handleSwitchMode('signup')}
              className="font-bold text-ripe-plum hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum rounded"
            >
              Create an account
            </button>
          </>
        )}
      </p>
    </Modal>
  );
}

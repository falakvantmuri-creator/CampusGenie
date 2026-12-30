import { useState, type FormEvent } from 'react';
import { Button, Input } from '@/src/components/ui';
import { useAuth } from '@/src/context/AuthContext';
import { useFormValidation } from '@/src/hooks';
import {
  validateEmail,
  validateLoginForm,
  validateRegistrationForm,
} from '@/src/utils';

export interface LoginPageProps {
  onSuccess?: () => void;
}

const INITIAL_FORM_VALUES = {
  fullName: '',
  email: '',
  password: '',
  role: 'Student',
};

export function LoginPage({ onSuccess }: LoginPageProps) {
  const { login, register, isLoading, error: authError, clearError } = useAuth();
  const [isSignup, setIsSignup] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const { values, errors, setField, validate, reset } = useFormValidation(
    INITIAL_FORM_VALUES,
    (formValues) => {
      return isSignup
        ? validateRegistrationForm(formValues)
        : validateLoginForm(formValues);
    },
  );

  const handleToggleMode = () => {
    setIsSignup((prev) => !prev);
    reset();
    clearError();
    setSuccessMessage(null);
  };

  const handleQuickDemoLogin = async () => {
    setField('email', 'student@campus.edu');
    setField('password', 'password123');
    clearError();
    setSuccessMessage(null);
    const ok = await login({ email: 'student@campus.edu', password: 'password123' });
    if (ok) {
      setSuccessMessage('Demo login successful! Opening CampusGenie...');
      if (onSuccess) {
        setTimeout(() => onSuccess(), 500);
      }
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearError();
    setSuccessMessage(null);
    if (!validate()) return;

    let ok = false;
    if (isSignup) {
      ok = await register({
        fullName: values.fullName,
        email: values.email,
        password: values.password,
      });
      if (ok) {
        setSuccessMessage('Account created successfully! Redirecting to CampusGenie...');
      }
    } else {
      ok = await login({
        email: values.email,
        password: values.password,
      });
      if (ok) {
        setSuccessMessage('Signed in successfully! Opening CampusGenie...');
      }
    }

    if (ok && onSuccess) {
      setTimeout(() => {
        onSuccess();
      }, 500);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-dark-plum via-luxury-purple to-ripe-plum px-4 py-12">
      <div className="w-full max-w-[440px] rounded-[24px] bg-soft-lavender p-8 sm:p-10 shadow-[0_18px_45px_rgba(50,17,61,0.25)] border border-white/20">
        <div className="text-center mb-8">
          <div className="inline-grid h-12 w-12 place-items-center rounded-[16px] bg-ripe-plum text-white shadow-inner mb-3 text-xl font-bold">
            ✦
          </div>
          <h1 className="font-display text-[28px] font-bold text-dark-plum tracking-tight">
            CampusGenie
          </h1>
          <p className="mt-1 text-[12px] text-[rgba(50,17,61,0.68)]">
            Your smart campus assistant — sign in to continue to your workspace.
          </p>
        </div>

        {authError ? (
          <div
            role="alert"
            className="mb-4 rounded-[12px] border border-ripe-plum/40 bg-ripe-plum/10 px-4 py-3 text-[11px] font-medium text-dark-plum"
          >
            {authError}
          </div>
        ) : null}

        {successMessage ? (
          <div
            role="status"
            className="mb-4 rounded-[12px] border border-green-600/40 bg-green-50 px-4 py-3 text-[11px] font-medium text-green-800"
          >
            {successMessage}
          </div>
        ) : null}

        {!isSignup ? (
          <div className="mb-4">
            <button
              type="button"
              onClick={() => void handleQuickDemoLogin()}
              disabled={isLoading}
              className="w-full rounded-[12px] border border-ripe-plum/35 bg-white py-2.5 px-4 text-[11px] font-semibold text-ripe-plum transition-colors hover:bg-soft-lavender flex items-center justify-center gap-2 shadow-sm"
            >
              <span>⚡</span> Quick Demo Student Login (student@campus.edu)
            </button>
            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-[rgba(75,32,107,0.15)]" />
              <span className="text-[10px] uppercase text-[rgba(50,17,61,0.5)] font-medium">or sign in manually</span>
              <div className="h-px flex-1 bg-[rgba(75,32,107,0.15)]" />
            </div>
          </div>
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
          {isSignup ? (
            <div>
              <label
                htmlFor="login-full-name"
                className="mb-1.5 block text-[11px] font-semibold text-dark-plum"
              >
                Full name
              </label>
              <Input
                id="login-full-name"
                autoComplete="name"
                value={values.fullName}
                onChange={(e) => setField('fullName', e.target.value)}
                placeholder="Your full name"
                disabled={isLoading}
              />
              {errors.fullName ? (
                <p className="mt-1 text-[10px] text-ripe-plum font-medium">
                  {errors.fullName}
                </p>
              ) : null}
            </div>
          ) : null}

          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-[11px] font-semibold text-dark-plum"
            >
              Email address
            </label>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              value={values.email}
              onChange={(e) => setField('email', e.target.value)}
              placeholder="student@campus.edu"
              disabled={isLoading}
            />
            {errors.email ? (
              <p className="mt-1 text-[10px] text-ripe-plum font-medium">
                {errors.email}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-[11px] font-semibold text-dark-plum"
            >
              Password
            </label>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                value={values.password}
                onChange={(e) => setField('password', e.target.value)}
                placeholder="Enter your password"
                disabled={isLoading}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[rgba(50,17,61,0.52)] hover:text-dark-plum text-xs font-medium"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {errors.password ? (
              <p className="mt-1 text-[10px] text-ripe-plum font-medium">
                {errors.password}
              </p>
            ) : null}
          </div>

          {isSignup ? (
            <div>
              <label
                htmlFor="login-role"
                className="mb-1.5 block text-[11px] font-semibold text-dark-plum"
              >
                Account Role
              </label>
              <select
                id="login-role"
                value={values.role}
                onChange={(e) => setField('role', e.target.value)}
                disabled={isLoading}
                className="w-full rounded-[12px] border border-[rgba(75,32,107,0.18)] bg-white px-3.5 py-2.5 text-[12px] text-dark-plum outline-none focus:border-ripe-plum"
              >
                <option value="Student">Student</option>
                <option value="Faculty">Faculty</option>
                <option value="Administrator">Administrator</option>
              </select>
            </div>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            disabled={isLoading}
            className="w-full mt-2 py-3 text-[12px]"
          >
            {isLoading ? 'Please wait…' : isSignup ? 'Create account' : 'Login'}
          </Button>
        </form>

        <div className="mt-6 text-center">
          <p className="text-[11px] text-[rgba(50,17,61,0.68)]">
            {isSignup ? 'Already have an account?' : 'New to CampusGenie?'}{' '}
            <button
              type="button"
              onClick={handleToggleMode}
              className="font-bold text-ripe-plum hover:underline focus:outline-none"
            >
              {isSignup ? 'Login here' : 'Create an account'}
            </button>
          </p>
        </div>
      </div>
    </main>
  );
}

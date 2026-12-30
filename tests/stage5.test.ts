import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiError, buildQueryString, requestJson } from '../src/api/httpClient';
import { appConfig, validateClientEnv } from '../src/config/app.config';
import { INITIAL_APP_STATE, appReducer } from '../src/context/AppContext';
import {
  AppError,
  normalizeEmail,
  normalizeError,
  validateConversationTitle,
  validateLoginForm,
  validateMessageContent,
  validateRegistrationForm,
} from '../src/utils';

describe('Stage 5 Frontend Infrastructure Suite (ISO 29119 / 25010 / OWASP ASVS)', () => {
  it('manages global state transitions cleanly via appReducer', () => {
    const opened = appReducer(INITIAL_APP_STATE, {
      type: 'OPEN_AUTH_MODAL',
      mode: 'signup',
    });
    assert.equal(opened.authModalOpen, true);
    assert.equal(opened.authModalMode, 'signup');

    const withLang = appReducer(opened, {
      type: 'SET_PREFERRED_LANGUAGE',
      language: 'kn',
    });
    assert.equal(withLang.preferredLanguage, 'kn');

    const ignoredLang = appReducer(withLang, {
      type: 'SET_PREFERRED_LANGUAGE',
      language: 'invalid-code',
    });
    assert.equal(ignoredLang.preferredLanguage, 'kn');

    const withConv = appReducer(ignoredLang, {
      type: 'SET_ACTIVE_CONVERSATION',
      id: 'conv-42',
    });
    assert.equal(withConv.activeConversationId, 'conv-42');

    const toasted = appReducer(withConv, {
      type: 'SHOW_TOAST',
      message: 'Saved!',
    });
    assert.equal(toasted.toastMessage, 'Saved!');

    const cleared = appReducer(toasted, { type: 'CLEAR_TOAST' });
    assert.equal(cleared.toastMessage, null);

    const closed = appReducer(cleared, { type: 'CLOSE_AUTH_MODAL' });
    assert.equal(closed.authModalOpen, false);
  });

  it('validates client env configuration and rejects exposed server secrets', () => {
    assert.ok(appConfig.requestTimeoutMs > 0);
    assert.ok(appConfig.maxMessageLength > 0);
    assert.equal(validateClientEnv({}).valid, true);

    const leaky = validateClientEnv({
      VITE_GEMINI_API_KEY: 'should-never-exist',
      VITE_MONGODB_URI: 'mongodb+srv://secret',
    });
    assert.equal(leaky.valid, false);
    assert.equal(leaky.issues.length, 2);
  });

  it('validates login, essential-field registration, messages, and titles', () => {
    assert.equal(normalizeEmail('  Student@Campus.EDU '), 'student@campus.edu');

    const badLogin = validateLoginForm({ email: 'not-an-email', password: '123' });
    assert.equal(badLogin.valid, false);
    assert.ok(badLogin.errors.email);
    assert.ok(badLogin.errors.password);

    const goodLogin = validateLoginForm({
      email: 'student@campus.edu',
      password: 'password123',
    });
    assert.equal(goodLogin.valid, true);

    const badReg = validateRegistrationForm({
      fullName: 'A',
      email: '',
      password: 'short',
    });
    assert.equal(badReg.valid, false);
    assert.ok(badReg.errors.fullName);
    assert.ok(badReg.errors.email);
    assert.ok(badReg.errors.password);

    assert.ok(validateMessageContent('   '));
    assert.equal(validateMessageContent('Explain OOP clearly'), null);
    assert.ok(validateMessageContent('x'.repeat(appConfig.maxMessageLength + 1)));
    assert.ok(validateConversationTitle(''));
    assert.equal(validateConversationTitle('DBMS notes'), null);
  });

  it('normalizes HTTP, network, timeout, and AppError safely', () => {
    assert.equal(normalizeError(new ApiError('Denied', 401)).category, 'unauthorized');
    assert.equal(normalizeError(new ApiError('Missing', 404)).category, 'not_found');
    assert.equal(normalizeError(new ApiError('Slow down', 429)).category, 'rate_limit');
    assert.equal(normalizeError(new ApiError('Boom', 503)).category, 'service');
    assert.equal(
      normalizeError(new AppError('Invalid field', { category: 'validation' })).category,
      'validation',
    );
    assert.equal(
      normalizeError(new DOMException('aborted', 'AbortError')).category,
      'timeout',
    );
    assert.equal(
      normalizeError(new TypeError('Failed to fetch')).category,
      'network',
    );
    assert.equal(normalizeError('raw error').category, 'unknown');
  });

  it('builds query strings and handles API error payloads safely', async () => {
    assert.equal(
      buildQueryString({ category: 'Career', search: 'intern', empty: '', skipped: undefined }),
      '?category=Career&search=intern',
    );

    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({ error: { code: 'RATE_LIMIT', message: 'Quota exceeded' } }),
          { status: 429, headers: { 'Content-Type': 'application/json' } },
        )) as typeof fetch;

      await assert.rejects(
        () => requestJson('/assistant/ask', { method: 'POST', body: '{}' }),
        (err: unknown) => {
          assert.ok(err instanceof ApiError);
          assert.equal(err.status, 429);
          assert.equal(err.code, 'RATE_LIMIT');
          assert.equal(err.message, 'Quota exceeded');
          return true;
        },
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { resetRepositories } from '../src/repositories';
import {
  createMockAuthService,
  isSessionExpired,
  resetAuthAdapter,
} from '../src/services/authService';

beforeEach(() => {
  resetRepositories();
  resetAuthAdapter();
});

describe('Stage 6 Authentication & Security Suite (OWASP ASVS / ISO 29119)', () => {
  it('validates empty and malformed login submissions', async () => {
    const auth = createMockAuthService();
    await assert.rejects(() => auth.login({ email: '', password: '' }), /required/i);
    await assert.rejects(() => auth.login({ email: 'bad', password: 'password123' }), /valid email/i);
    await assert.rejects(
      () => auth.login({ email: 'student@campus.edu', password: '123' }),
      /at least 6/i,
    );
  });

  it('returns generic non-enumerating errors for invalid credentials', async () => {
    const auth = createMockAuthService();
    await assert.rejects(
      () => auth.login({ email: 'unknown@campus.edu', password: 'password123' }),
      /^.*Invalid email or password\.$/,
    );
    await assert.rejects(
      () => auth.login({ email: 'student@campus.edu', password: 'invalid' }),
      /^.*Invalid email or password\.$/,
    );
  });

  it('signs in demo student without storing or returning passwords', async () => {
    const auth = createMockAuthService();
    const session = await auth.login({
      email: 'STUDENT@campus.edu',
      password: 'password123',
    });

    assert.equal(session.user.email, 'student@campus.edu');
    assert.equal(session.isMock, true);
    assert.equal(isSessionExpired(session), false);
    assert.equal('password' in session.user, false);
    assert.equal('passwordHash' in session.user, false);
    assert.equal('password' in session, false);

    const active = await auth.getSession();
    assert.equal(active?.sessionToken, session.sessionToken);

    await auth.logout();
    assert.equal(await auth.getSession(), null);
  });

  it('validates essential-field registration and rejects duplicate emails', async () => {
    const auth = createMockAuthService();
    await assert.rejects(
      () => auth.register({ fullName: 'A', email: 'new@campus.edu', password: 'password123' }),
      /at least 2/i,
    );
    await assert.rejects(
      () => auth.register({ fullName: 'Priya Nair', email: 'student@campus.edu', password: 'password123' }),
      /already exists/i,
    );

    const created = await auth.register({
      fullName: 'Priya Nair',
      email: 'priya@campus.edu',
      password: 'securePassword123',
    });
    assert.equal(created.user.email, 'priya@campus.edu');
    assert.equal(created.profile.fullName, 'Priya Nair');
    assert.equal('password' in created.user, false);
  });

  it('detects expired sessions and returns safe recovery responses', async () => {
    assert.equal(isSessionExpired(null), true);
    const auth = createMockAuthService();
    const session = await auth.login({
      email: 'student@campus.edu',
      password: 'password123',
    });
    assert.equal(
      isSessionExpired({ ...session, expiresAt: '2020-01-01T00:00:00.000Z' }),
      true,
    );

    await assert.rejects(() => auth.requestPasswordRecovery('bad-email'), /valid email/i);
    const recovery = await auth.requestPasswordRecovery('any@campus.edu');
    assert.ok(recovery.message.toLowerCase().includes('if an account exists'));
  });
});

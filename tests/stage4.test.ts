import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { isNavRouteActive } from '../src/components/navigation/TopNav';
import { APP_ROUTES, findRouteDefinition } from '../src/config/routes';
import { DEMO_USER_ID, resetRepositories } from '../src/repositories';
import {
  conversationService,
  eventService,
  profileService,
  studyPlanService,
} from '../src/services';

beforeEach(() => {
  resetRepositories();
});

describe('Stage 4 Navigation & Dashboard Suite (ISO/IEC/IEEE 29119)', () => {
  it('registers /dashboard alongside all existing routes without faculty/admin routes', () => {
    const paths = APP_ROUTES.map((r) => r.path);
    assert.ok(paths.includes('/dashboard'));
    assert.ok(findRouteDefinition('/dashboard'));
    assert.equal(paths.some((p) => p.includes('admin') || p.includes('faculty')), false);
  });

  it('computes active navigation states accurately including / -> AI Chatbot', () => {
    assert.equal(isNavRouteActive('/', '/assistant'), true);
    assert.equal(isNavRouteActive('/assistant', '/assistant'), true);
    assert.equal(isNavRouteActive('/dashboard', '/dashboard'), true);
    assert.equal(isNavRouteActive('/dashboard', '/assistant'), false);
    assert.equal(isNavRouteActive('/events', '/events'), true);
  });

  it('loads student-facing dashboard data cleanly from mock repositories', async () => {
    const [profile, threads, plans, events, saved] = await Promise.all([
      profileService.getProfile(DEMO_USER_ID),
      conversationService.listThreads(DEMO_USER_ID),
      studyPlanService.listPlans(DEMO_USER_ID),
      eventService.searchEvents({}, DEMO_USER_ID),
      eventService.listSavedEvents(DEMO_USER_ID),
    ]);

    assert.ok(profile?.fullName);
    assert.ok(threads.length >= 1);
    assert.ok(plans.length >= 1);
    assert.ok(events.length >= 1);
    assert.ok(saved.length >= 1);
  });
});

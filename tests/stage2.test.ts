import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { API_ENDPOINTS } from '../src/api/endpoints';
import { APP_ROUTES, findRouteDefinition } from '../src/config/routes';
import {
  DEMO_COLLEGE_ID,
  DEMO_USER_ID,
  OTHER_COLLEGE_ID,
  getRepositories,
  resetRepositories,
} from '../src/repositories';
import {
  assistantService,
  conversationService,
  eventService,
  knowledgeService,
  profileService,
  resourceService,
  scheduleService,
  studyPlanService,
} from '../src/services';
import { formatShortDate } from '../src/utils';

beforeEach(() => {
  resetRepositories();
});

describe('Stage 2 Architecture & Regression Suite (ISO/IEC/IEEE 29119)', () => {
  it('fixes UTC timezone date shift in formatShortDate', () => {
    assert.equal(formatShortDate('2026-12-29'), 'Dec 29');
    assert.equal(formatShortDate('invalid-date'), 'invalid-date');
  });

  it('registers all existing and documented MVP routes', () => {
    const paths = APP_ROUTES.map((r) => r.path);
    for (const expected of [
      '/',
      '/assistant',
      '/study-planner',
      '/events',
      '/resources',
      '/schedule',
      '/profile',
    ]) {
      assert.ok(paths.includes(expected as (typeof paths)[number]), `Missing route ${expected}`);
      assert.ok(findRouteDefinition(expected), `Route lookup failed for ${expected}`);
    }
    assert.equal(findRouteDefinition('/does-not-exist'), undefined);
  });

  it('preserves API endpoint keys and adds documented REST groups', () => {
    assert.equal(API_ENDPOINTS.resources, '/resources');
    assert.equal(API_ENDPOINTS.schedule, '/schedule');
    assert.equal(API_ENDPOINTS.assistantAsk, '/assistant/ask');
    assert.equal(API_ENDPOINTS.studyPlans, '/study-plans');
    assert.equal(API_ENDPOINTS.events, '/events');
    assert.equal(API_ENDPOINTS.savedEventById('evt 1'), '/saved-events/evt%201');
  });

  it('preserves Stage 1 resource, schedule, and assistant services', async () => {
    const resources = await resourceService.listResources({ category: 'Library' });
    assert.equal(resources.length, 1);
    assert.equal(resources[0].id, 'res-library');

    const schedule = await scheduleService.listUpcoming();
    assert.ok(schedule.length >= 4);

    const { userMessage, assistantReply } = await assistantService.sendMessage(
      'When is the main library open?',
    );
    assert.equal(userMessage.role, 'user');
    assert.equal(assistantReply.message.role, 'assistant');
    assert.ok(assistantReply.matchedResources.some((r) => r.id === 'res-library'));

    const cleared = await assistantService.clearMessages();
    assert.equal(cleared.length, 1);
  });

  it('enforces multi-college tenant isolation on events and RAG vector queries', async () => {
    const northEvents = await eventService.searchEvents({ collegeId: DEMO_COLLEGE_ID });
    assert.ok(northEvents.length > 0);
    assert.ok(northEvents.every((evt) => evt.collegeId === DEMO_COLLEGE_ID));

    const southEvents = await eventService.searchEvents({ collegeId: OTHER_COLLEGE_ID });
    assert.equal(southEvents.length, 1);
    assert.equal(southEvents[0].title, 'Southfield Orientation Day');

    const ragMatch = await knowledgeService.askCollegeKnowledge('college ID card examinations', {
      collegeId: DEMO_COLLEGE_ID,
    });
    assert.equal(ragMatch.found, true);
    assert.ok(!ragMatch.answerText.toLowerCase().includes('southfield'));

    const missingCollege = await knowledgeService.askCollegeKnowledge('examination rules', {
      collegeId: null,
    });
    assert.equal(missingCollege.found, false);
    assert.ok(missingCollege.answerText.toLowerCase().includes('unavailable'));

    const noEvidence = await knowledgeService.askCollegeKnowledge('quantum teleportation', {
      collegeId: DEMO_COLLEGE_ID,
    });
    assert.equal(noEvidence.found, false);
    assert.ok(noEvidence.answerText.toLowerCase().includes('not found'));
  });

  it('prevents duplicate saved events and enforces student ownership', async () => {
    const savedRepo = getRepositories().savedEvents;
    await savedRepo.save(DEMO_USER_ID, 'evt-2');
    await savedRepo.save(DEMO_USER_ID, 'evt-2');
    const savedList = await savedRepo.listByUserId(DEMO_USER_ID);
    const evt2Entries = savedList.filter((item) => item.eventId === 'evt-2');
    assert.equal(evt2Entries.length, 1);

    const toggledOff = await eventService.toggleSavedEvent('evt-2', true, DEMO_USER_ID);
    assert.equal(toggledOff, false);

    // Other user cannot access or delete DEMO_USER_ID threads or study plans
    const createdThread = await conversationService.createThread('My thread', DEMO_USER_ID);
    assert.equal(await conversationService.renameThread(createdThread.id, 'Hack', 'other-user'), null);
    assert.equal(await conversationService.deleteThread(createdThread.id, 'other-user'), false);
    assert.equal(await conversationService.deleteThread(createdThread.id, DEMO_USER_ID), true);

    const plans = await studyPlanService.listPlans(DEMO_USER_ID);
    assert.ok(plans.length >= 1);
    assert.equal(await studyPlanService.deletePlan(plans[0].id, 'other-user'), false);
  });

  it('updates student profile preferences cleanly', async () => {
    const updated = await profileService.updateProfile({
      fullName: 'Aarav S.',
      preferredLanguage: 'kn',
    });
    assert.equal(updated.fullName, 'Aarav S.');
    assert.equal(updated.preferredLanguage, 'kn');
  });
});

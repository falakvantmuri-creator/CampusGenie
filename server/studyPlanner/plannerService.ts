import { AiOrchestrationError, getGeminiAdapter, mapProviderError, type GeminiClientAdapter } from '../ai';
import { readServerEnv, type ServerEnvConfig } from '../config/env';
import { buildStudyPlanPrompt } from './promptBuilder';
import type { GeneratedStudyPlanDraft } from './types';
import {
  formatScheduleByDay,
  validateGeneratedSchedule,
  validateStudyPlanInput,
} from './validator';

export interface GenerateStudyPlanOptions {
  adapter?: GeminiClientAdapter;
  config?: ServerEnvConfig;
}

function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(withoutFences);
  } catch {
    throw new AiOrchestrationError(
      'INVALID_AI_RESPONSE',
      'The AI returned an unreadable study plan format. Please try regenerating.',
      { status: 502, retryable: true },
    );
  }
}

/**
 * Generates and validates a structured study timetable using Stage 8's
 * shared Gemini adapter boundary (no duplicate Gemini client).
 */
export async function generateStudyPlan(
  rawBody: unknown,
  options: GenerateStudyPlanOptions = {},
): Promise<GeneratedStudyPlanDraft> {
  const config = options.config ?? readServerEnv();
  const adapter = options.adapter ?? getGeminiAdapter();

  const normalizedInput = validateStudyPlanInput(rawBody);
  const prompt = buildStudyPlanPrompt(normalizedInput);

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(
        new AiOrchestrationError(
          'GEMINI_TIMEOUT',
          'Generating your study plan took too long. Please try again.',
          { status: 504, retryable: true },
        ),
      );
    }, config.geminiTimeoutMs);
  });

  let rawText: string | undefined;
  try {
    const result = await Promise.race([
      adapter.generateText({
        model: config.geminiModel,
        systemInstruction: prompt.systemInstruction,
        input: prompt.input,
        signal: controller.signal,
      }),
      timeoutPromise,
    ]);
    rawText = result.text;
  } catch (err: unknown) {
    throw mapProviderError(err);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }

  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new AiOrchestrationError(
      'INVALID_AI_RESPONSE',
      'The AI returned an empty study plan response. Please try again.',
      { status: 502, retryable: true },
    );
  }

  const parsed = extractJsonObject(rawText) as {
    title?: unknown;
    goals?: unknown;
    schedule?: unknown;
  };

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AiOrchestrationError(
      'INVALID_AI_RESPONSE',
      'The AI returned an invalid study plan object.',
      { status: 502, retryable: true },
    );
  }

  const { sessions, warnings } = validateGeneratedSchedule(parsed.schedule);

  const aiGoals = Array.isArray(parsed.goals)
    ? parsed.goals
        .filter((g): g is string => typeof g === 'string')
        .map((g) => g.trim())
        .filter(Boolean)
        .slice(0, 10)
    : [];

  const title =
    typeof parsed.title === 'string' && parsed.title.trim()
      ? parsed.title.trim().slice(0, 120)
      : normalizedInput.title;

  return {
    title,
    subjects: normalizedInput.subjects,
    examDates: normalizedInput.examDates,
    availability: normalizedInput.availability,
    goals: normalizedInput.goals.length > 0 ? normalizedInput.goals : aiGoals,
    schedule: sessions,
    formattedByDay: formatScheduleByDay(sessions),
    warnings,
  };
}

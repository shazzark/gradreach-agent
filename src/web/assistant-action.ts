'use server';

import { withOwnerData } from './owner-data.ts';
import { answerQuestion, type AssistantReply } from './assistant.ts';

export async function askGradReach(question: string, programId?: string): Promise<AssistantReply> {
  try {
    return await withOwnerData(repositories => answerQuestion(repositories, question, programId));
  } catch (error) {
    return { message: error instanceof Error && error.name === 'OwnerAccessDenied'
      ? 'Your session expired. Sign in again to ask a question.'
      : 'I could not read your workspace. Please try again.', answers: [] };
  }
}

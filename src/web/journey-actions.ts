'use server';

import { OwnerAccessDenied } from './owner-repository-gateway.ts';
import { revalidatePath } from 'next/cache';
import type { JourneyOperation } from '../infrastructure/mongo-storage.ts';
import { withOwnerData } from './owner-data.ts';

export async function updateJourney(id: string, operation: JourneyOperation, task?: string): Promise<'saved' | 'expired'> {
  try {
    await withOwnerData(({ journey }) => journey.update(id, operation, task));
  } catch (error) {
    if (error instanceof OwnerAccessDenied) return 'expired';
    throw error;
  }
  revalidatePath('/workspace');
  return 'saved';
}

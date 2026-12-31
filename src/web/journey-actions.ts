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

export async function saveApplicationPlan(id: string, input: unknown) {
  try {
    const saved = await withOwnerData(({ journey }) => journey.savePlan(id, input));
    if (!saved) return 'conflict';
  } catch (error) {
    if (error instanceof OwnerAccessDenied) return 'expired';
    return 'unavailable';
  }
  revalidatePath('/workspace');
  return 'saved';
}

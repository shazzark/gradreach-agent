'use server';

import { revalidatePath } from 'next/cache';
import type { JourneyItem, JourneyOperation } from '../infrastructure/mongo-storage.ts';
import { withOwnerData } from './owner-data.ts';

export async function loadJourney(): Promise<JourneyItem[]> {
  return withOwnerData(({ journey }) => journey.list());
}

export async function updateJourney(id: string, operation: JourneyOperation, task?: string): Promise<void> {
  await withOwnerData(({ journey }) => journey.update(id, operation, task));
  revalidatePath('/workspace');
}

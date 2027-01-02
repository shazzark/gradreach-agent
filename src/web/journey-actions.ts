'use server';

import { webEvent } from '../infrastructure/monitor-events.ts';
import { OwnerAccessDenied } from './owner-repository-gateway.ts';
import { revalidatePath } from 'next/cache';
import type { JourneyOperation } from '../infrastructure/mongo-storage.ts';
import { withOwnerData } from './owner-data.ts';

export async function updateJourney(id: string, operation: JourneyOperation, task?: string): Promise<'saved' | 'expired'> {
  try {
    await withOwnerData(({ journey }) => journey.update(id, operation, task));
    await webEvent({ category: 'application', action: operation, status: 'success' });
  } catch (error) {
    if (error instanceof OwnerAccessDenied) return 'expired';
    await webEvent({ category: 'application', action: 'journey_update', status: 'failed', reason: 'update_unavailable' });
    throw error;
  }
  revalidatePath('/workspace');
  return 'saved';
}

export async function saveApplicationPlan(id: string, input: unknown) {
  try {
    const saved = await withOwnerData(({ journey }) => journey.savePlan(id, input));
    if (!saved) {
      await webEvent({ category: 'application', action: 'save_plan', status: 'failed', reason: 'version_conflict' });
      return 'conflict';
    }
    await webEvent({ category: 'application', action: 'save_plan', status: 'success' });
  } catch (error) {
    if (error instanceof OwnerAccessDenied) return 'expired';
    await webEvent({ category: 'application', action: 'save_plan', status: 'failed', reason: 'update_unavailable' });
    return 'unavailable';
  }
  revalidatePath('/workspace');
  return 'saved';
}

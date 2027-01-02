import { createHash } from 'node:crypto';
import { runOpportunityDiscovery } from '../application/opportunity-discovery.ts';
import { createSearchProvider } from '../infrastructure/search-provider.ts';
import '../infrastructure/local-env.ts';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { runAutomaticDiscovery } from '../application/automatic-discovery.ts';
import { OFFICIAL_HOSTS_BY_REGION } from '../config/official-host-allowlist.ts';
import { fetchOfficialPage } from '../application/research-discovery.ts';

import { MongoClient } from 'mongodb';
import { connectUserMongoStorage } from '../infrastructure/mongo-storage.ts';
import { pulseSchedulerHeartbeat } from './scheduler-heartbeat-pulse.ts';

const POLL_INTERVAL_MS = 60_000;

type UserStorage = Awaited<ReturnType<typeof connectUserMongoStorage>>;

export interface DiscoverySchedulerDependencies {
  listVerifiedUserIds(): AsyncIterable<string>;
  connectUser(userId: string): Promise<UserStorage>;
  discover: typeof runAutomaticDiscovery;
  research: typeof runOpportunityDiscovery;
}

async function* listVerifiedUserIds(): AsyncIterable<string> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MongoDB is not configured');
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const users = client.db(process.env.MONGODB_DATABASE || undefined).collection<{ _id: string; emailVerifiedAt: Date; suspendedAt?: Date | null }>('users');
    const cursor = users.find({ suspendedAt: null, emailVerifiedAt: { $type: 'date' } }, { projection: { _id: 1 } });
    for await (const user of cursor) {
      if (typeof user._id === 'string' && user._id.length > 0 && user._id.length <= 128) yield user._id;
    }
  } finally {
    await client.close();
  }
}

const dependencies: DiscoverySchedulerDependencies = {
  listVerifiedUserIds,
  connectUser: connectUserMongoStorage,
  discover: runAutomaticDiscovery,
  research: runOpportunityDiscovery,
};

/** Execute one bounded user-by-user pass. A failed account never exposes details or stops others. */
export async function runDiscoverySchedulerCycle(
  overrides: Partial<DiscoverySchedulerDependencies> = {},
  shouldStop: () => boolean = () => false,
): Promise<{ processed: number; failed: number }> {
  const deps = { ...dependencies, ...overrides };
  let processed = 0;
  let failed = 0;
  for await (const userId of deps.listVerifiedUserIds()) {
    if (shouldStop()) break;
    let storage: UserStorage | undefined;
    try {
      storage = await deps.connectUser(userId);
      await pulseSchedulerHeartbeat(storage.repositories.schedulerHeartbeat, 'discovery');
      const profile = await storage.repositories.profiles.get('primary');
      if (profile) {
        const hosts = Object.fromEntries(Object.entries(OFFICIAL_HOSTS_BY_REGION).map(([country, entries]) => [country, [...entries]]));
        const completed = await deps.discover({
          repositories: {
            candidates: storage.repositories.candidates,
            profile: storage.repositories.profiles,
            schedule: storage.repositories.discoverySchedule,
            runs: storage.repositories.discoveryRuns,
            checks: storage.repositories.discoveryChecks,
            confirmedProfessors: storage.repositories.confirmedProfessors,
          },
          configuredCountries: profile.applicant.target.countries,
          verifiedCountries: Object.keys(OFFICIAL_HOSTS_BY_REGION),
          mode: 'open-web',
          provider: createSearchProvider(storage.repositories.usage),
          officialHostsByRegion: hosts,
          countryCodesByRegion: COUNTRY_CODES,
          fetchPage: (url, allowed, openWeb) => fetchOfficialPage(url, allowed, fetch, undefined, openWeb),
          taskName: 'GradReach Discovery Worker',
          workerId: `GradReach Discovery Worker:${process.pid}`,
        });
        // Only the worker that finished a regular country slot can start the companion run.
        if (!shouldStop() && completed.state === 'completed' && 'id' in completed && completed.id &&
            completed.trigger === 'scheduled' && completed.runKind === 'country' && completed.country) {
          const repositories = storage.repositories;
          const schedule = await repositories.discoverySchedule.get();
          const country = completed.country;
          if (schedule?.researchOpportunities === true && schedule.enabled && !schedule.paused && !schedule.sweepOnce &&
              (!schedule.countries.length || schedule.countries.includes(country))) {
            const current = await repositories.profiles.get('primary');
            if (current?.applicant.target.countries.includes(country)) {
              const requestId = createHash('sha256').update('scheduled:' + completed.id).digest('hex').slice(0, 36);
              await deps.research({ repositories, profile: current, web: true, country, trigger: 'scheduled',
                requestId, provider: createSearchProvider(repositories.usage) });
            }
          }
        }
      }
      processed += 1;
    } catch {
      failed += 1;
      process.stderr.write('Automatic discovery failed for one account; check worker configuration.\n');
    } finally {
      try { await storage?.close(); } catch { /* Do not expose connection details. */ }
    }
  }
  return { processed, failed };
}

export async function runDiscoveryScheduler(overrides: Partial<DiscoverySchedulerDependencies> = {}): Promise<void> {
  if (process.env.GRADREACH_DISCOVERY_SCHEDULER_ENABLED !== 'true') {
    process.stdout.write('Automatic discovery is disabled. Set GRADREACH_DISCOVERY_SCHEDULER_ENABLED=true after configuring worker deployment.\n');
    return;
  }
  let stop = false;
  let wake!: () => void;
  const stopped = new Promise<void>((resolvePromise) => { wake = resolvePromise; });
  const stopScheduler = () => { stop = true; wake(); };
  process.once('SIGINT', stopScheduler);
  process.once('SIGTERM', stopScheduler);
  try {
    while (!stop) {
      try {
        await runDiscoverySchedulerCycle(overrides, () => stop);
      } catch {
        process.stderr.write('Automatic discovery worker cycle failed; check local configuration and MongoDB availability.\n');
      }
      if (!stop) await Promise.race([new Promise<void>((resolvePromise) => setTimeout(resolvePromise, POLL_INTERVAL_MS)), stopped]);
    }
  } finally {
    process.removeListener('SIGINT', stopScheduler);
    process.removeListener('SIGTERM', stopScheduler);
  }
}

const COUNTRY_CODES: Record<string, string> = {
  Belgium: 'BE', Australia: 'AU', Canada: 'CA', China: 'CN', Italy: 'IT', Japan: 'JP', 'New Zealand': 'NZ',
  'South Korea': 'KR', Switzerland: 'CH', Portugal: 'PT', 'United States': 'US', 'Bosnia and Herzegovina': 'BA',
  Bulgaria: 'BG', Croatia: 'HR', Czechia: 'CZ', Denmark: 'DK', Estonia: 'EE', Finland: 'FI', France: 'FR', Germany: 'DE',
  Greece: 'GR', Hungary: 'HU', Iceland: 'IS', Ireland: 'IE', Latvia: 'LV', Liechtenstein: 'LI', Lithuania: 'LT',
  Luxembourg: 'LU', Malta: 'MT', Moldova: 'MD', Montenegro: 'ME', Netherlands: 'NL', Norway: 'NO', Poland: 'PL', Russia: 'RU',
  Serbia: 'RS', Slovakia: 'SK', Slovenia: 'SI', Spain: 'ES', Sweden: 'SE', Ukraine: 'UA', 'United Kingdom': 'GB',
};

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await runDiscoveryScheduler().catch(() => {
    process.stderr.write('Could not start the discovery scheduler; check local configuration and MongoDB access.\n');
    process.exitCode = 1;
  });
}

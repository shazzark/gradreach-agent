import '../infrastructure/local-env.ts';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { resetLocalData } from '../application/reset-local-data.ts';

export async function runResetLocalData(args: string[]): Promise<void> {
  if (args.some((arg) => arg !== '--yes' && arg !== '--dry-run')) throw new Error('Only --yes and --dry-run are supported.');
  const result = await resetLocalData({
    uri: process.env.MONGODB_URI ?? '',
    ...(process.env.MONGODB_DATABASE ? { databaseName: process.env.MONGODB_DATABASE } : {}),
    root: process.cwd(),
    ...(process.env.GRADREACH_ALLOW_DATA_RESET !== undefined ? { allowReset: process.env.GRADREACH_ALLOW_DATA_RESET } : {}),
    ...(process.env.NODE_ENV !== undefined ? { nodeEnv: process.env.NODE_ENV } : {}),
    yes: args.includes('--yes'),
    dryRun: args.includes('--dry-run'),
  }, (path, count) => {
    process.stdout.write(`Backup completed at ${path} (${count} files).\n`);
  });
  if (result.dryRun) {
    process.stdout.write('Dry run. No files or collections were changed.\n');
    process.stdout.write(`Collections to back up and drop: ${JSON.stringify(result.collectionsBackedUp)}\n`);
    process.stdout.write(`Local files to back up and remove: ${JSON.stringify(result.filesPlanned)}\n`);
  } else {
    process.stdout.write(`Backup directory: ${result.backupPath}\n`);
    process.stdout.write(`Collections backed up: ${JSON.stringify(result.collectionsBackedUp)}\n`);
    process.stdout.write(`Collections dropped: ${JSON.stringify(result.collectionsDropped)}\n`);
    process.stdout.write(`Local files removed: ${JSON.stringify(result.filesRemoved)}\n`);
    process.stdout.write(`Remaining non-system collections: ${result.remainingCollectionCount}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await runResetLocalData(process.argv.slice(2)).catch((error: unknown) => {
    // Driver errors can contain credentials and must never be printed verbatim.
    const safe = error instanceof Error && /^(Set GRADREACH|Reset is forbidden|Pass --yes|MONGODB_URI must|The selected database name|Only --yes)/.test(error.message)
      ? error.message : 'Reset failed. Check local configuration and backup contents before retrying.';
    process.stderr.write(safe + '\n');
    process.exitCode = 1;
  });
}

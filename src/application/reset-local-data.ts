import { createHash, randomUUID } from 'node:crypto';
import { copyFile, lstat, mkdir, open, readdir, readFile, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { BSON, MongoClient, type Db } from 'mongodb';

export interface ResetOptions {
  uri: string;
  databaseName?: string;
  root: string;
  allowReset?: string;
  nodeEnv?: string;
  yes: boolean;
  dryRun: boolean;
}

export interface ResetResult {
  backupPath?: string;
  collectionsBackedUp: string[];
  collectionsDropped: string[];
  filesRemoved: string[];
  remainingCollectionCount: number;
  filesPlanned: string[];
  dryRun: boolean;
}

// Only discovery-specific locations are targeted. Other private-data, report,
// and output directories can contain credentials or owner-created documents.
const ARTIFACT_DIRECTORIES = [
  'private-data/discovery-previews',
  'outputs/discovery-previews',
  'reports/discovery-previews',
];
const PROTECTED_FILE = /^(?:\.env(?:\..*)?|private\.profile(?:\..*)?\.json|.*(?:gmail-token|oauth-token|oauth-client).*)$/i;

export function validateResetOptions(options: ResetOptions): string {
  if (options.allowReset !== 'true') throw new Error('Set GRADREACH_ALLOW_DATA_RESET=true to use this command.');
  if (options.nodeEnv === 'production') throw new Error('Reset is forbidden in production.');
  if (!options.yes && !options.dryRun) throw new Error('Pass --yes to confirm the reset.');
  if (!options.uri?.trim()) throw new Error('MONGODB_URI must be configured.');
  const client = new MongoClient(options.uri);
  const name = options.databaseName ? client.db(options.databaseName).databaseName : client.db().databaseName;
  if (!name || /prod/i.test(name) || ['admin', 'config', 'local'].includes(name.toLowerCase())) {
    throw new Error('The selected database name is not permitted for reset.');
  }
  return name;
}

async function filesInDirectory(root: string, target: string): Promise<string[]> {
  const directory = resolve(root, target);
  const fromRoot = relative(root, directory);
  if (!fromRoot || fromRoot.startsWith('..' + sep) || isAbsolute(fromRoot)) throw new Error('Invalid artifact directory.');
  // Reject symlinks in every existing path component. Never follow a link into
  // an unrelated directory, including private-data/backups.
  let current = root;
  for (const component of fromRoot.split(sep)) {
    current = join(current, component);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink()) throw new Error('Artifact paths must not contain symbolic links.');
      if (!info.isDirectory()) throw new Error('An artifact path is not a directory.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }
  const files: string[] = [];
  async function walk(dir: string): Promise<void> {
    for (const name of await readdir(dir)) {
      const path = join(dir, name);
      const info = await lstat(path);
      if (info.isSymbolicLink()) throw new Error('Artifact directories must not contain symbolic links.');
      if (info.isDirectory()) await walk(path);
      else if (info.isFile() && !PROTECTED_FILE.test(name)) files.push(relative(root, path));
      else if (!info.isFile()) throw new Error('Unsupported entry in artifact directory.');
    }
  }
  await walk(directory);
  return files.sort();
}

async function collectionNames(db: Db): Promise<string[]> {
  const names = await db.listCollections({}, { nameOnly: true }).toArray();
  return names.map((entry) => entry.name).filter((name) => !name.startsWith('system.')).sort();
}

function collectionFileName(name: string): string {
  // Encoding also avoids Windows path separators and reserved characters.
  if (/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,175}$/.test(name) &&
      !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) &&
      !name.endsWith('.') && name !== 'collections') return name + '.json';
  const encoded = Buffer.from(name, 'utf8').toString('hex');
  if (!encoded || encoded.length > 175) throw new Error('Collection name is too long for a backup filename.');
  return '_encoded_' + encoded + '.json';
}

async function exportCollection(db: Db, name: string, path: string): Promise<void> {
  const file = await open(path, 'wx', 0o600);
  try {
    await file.writeFile('[\n');
    let first = true;
    for await (const document of db.collection(name).find()) {
      await file.writeFile((first ? '' : ',\n') + BSON.EJSON.stringify(document, { relaxed: false }));
      first = false;
    }
    await file.writeFile('\n]\n');
    await file.sync();
  } finally {
    await file.close();
  }
}

async function digest(path: string): Promise<string> {
  return createHash('sha256').update(await readFile(path)).digest('hex');
}

export async function resetLocalData(options: ResetOptions, onBackupReady?: (backupPath: string, fileCount: number) => void): Promise<ResetResult> {
  const databaseName = validateResetOptions(options);
  const root = resolve(options.root);
  const client = new MongoClient(options.uri);
  try {
    await client.connect();
    const db = client.db(databaseName);
    const collections = await collectionNames(db);
    const files = (await Promise.all(ARTIFACT_DIRECTORIES.map((dir) => filesInDirectory(root, dir)))).flat().sort();
    if (options.dryRun) {
      return { collectionsBackedUp: collections, collectionsDropped: [], filesRemoved: [], remainingCollectionCount: collections.length, filesPlanned: files, dryRun: true };
    }

    // Check backup ancestors before creating anything to avoid following a
    // user-supplied symlink into a protected or unrelated location.
    for (const part of ['private-data', 'private-data/backups']) {
      const path = resolve(root, part);
      try {
        const info = await lstat(path);
        if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Backup path must be a real directory.');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        await mkdir(path, { mode: 0o700 });
      }
    }
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = resolve(root, 'private-data', 'backups', `reset-${timestamp}-${randomUUID()}`);
    await mkdir(backupPath, { mode: 0o700 });
    const mongoDir = join(backupPath, 'mongo');
    const filesDir = join(backupPath, 'files');
    await mkdir(mongoDir, { mode: 0o700 });
    await mkdir(filesDir, { mode: 0o700 });
    const manifest: Record<string, string> = {};
    const filenames = collections.map(collectionFileName);
    if (new Set(filenames.map((name) => name.toLowerCase())).size !== filenames.length) {
      throw new Error('Collection names collide as backup filenames.');
    }
    for (const name of collections) {
      const filename = collectionFileName(name);
      await exportCollection(db, name, join(mongoDir, filename));
      manifest[filename] = name;
    }
    for (const file of files) {
      const source = resolve(root, file);
      const target = resolve(filesDir, file);
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      await copyFile(source, target, 1);
      if (await digest(source) !== await digest(target)) throw new Error('Local artifact backup verification failed.');
    }
    const index = await open(join(mongoDir, 'collections.json'), 'wx', 0o600);
    try {
      await index.writeFile(JSON.stringify(manifest, null, 2));
      await index.sync();
    } finally { await index.close(); }
    // No deletion occurs until every collection and file backup succeeds.
    const currentCollections = await collectionNames(db);
    if (JSON.stringify(currentCollections) !== JSON.stringify(collections)) throw new Error('Collections changed during backup. No data was deleted.');
    for (const file of files) {
      if (await digest(resolve(root, file)) !== await digest(resolve(filesDir, file))) {
        throw new Error('Local artifacts changed during backup. No data was deleted.');
      }
    }
    onBackupReady?.(backupPath, collections.length + files.length + 1);
    const dropped: string[] = [];
    for (const name of collections) {
      await db.collection(name).drop();
      dropped.push(name);
    }
    const removed: string[] = [];
    for (const file of files) {
      await unlink(resolve(root, file));
      removed.push(file);
    }
    return { backupPath, collectionsBackedUp: collections, collectionsDropped: dropped, filesRemoved: removed,
      remainingCollectionCount: (await collectionNames(db)).length, filesPlanned: files, dryRun: false };
  } finally {
    await client.close();
  }
}

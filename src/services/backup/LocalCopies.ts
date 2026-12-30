import { Directory, File, Paths } from 'expo-file-system';
import { backupService } from './BackupService';
import { preferences } from '../../features/device';
import { todayLocal } from '../../utils/date';

const namePattern = /^walleaf-\d{4}-\d{2}-\d{2}-\d+\.json$/;
const folder = () => new Directory(Paths.document, 'recovery');
export function retainedCopies(names: string[], limit: number) {
  const days = new Set<string>();
  return names
    .filter((n) => namePattern.test(n))
    .sort()
    .reverse()
    .filter((n) => {
      const day = n.slice(8, 18);
      if (days.has(day) || days.size >= limit) return false;
      days.add(day);
      return true;
    });
}
export function localCopies() {
  const dir = folder();
  if (!dir.exists) return [];
  return dir
    .list()
    .filter(
      (file): file is File =>
        file instanceof File && namePattern.test(file.name),
    )
    .sort((a, b) => b.name.localeCompare(a.name));
}
let timer: ReturnType<typeof setTimeout> | undefined;
let current: Promise<void> | undefined;
let failure = false;
export function copyFailed() {
  return failure;
}
let queued=false;
export async function pauseCopies() {
  queued=false;
  clearTimeout(timer);
  await current?.catch(() => {});
}
export function createCopy() {
  if (current) {queued=true; return current;}
  current = (async () => {
    const limit = Number(preferences().copies);
    if (![3, 7, 14].includes(limit)) return;
    const text = await backupService.export();
    const dir = folder();
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    const file = new File(dir, 'pending.tmp');
    file.create({ overwrite: true });
    try {
      file.write(text);
      if ((await file.text()) !== text)
        throw Error('Could not verify the new recovery copy.');
      file.move(
        new File(dir, 'walleaf-' + todayLocal() + '-' + Date.now() + '.json'),
      );
    } catch (e) {
      if (file.exists) file.delete();
      throw e;
    }
    const files = localCopies();
    const keep = new Set(
      retainedCopies(
        files.map((f) => f.name),
        limit,
      ),
    );
    for (const old of files) if (!keep.has(old.name)) old.delete();
    failure = false;
  })()
    .catch((e) => {
      failure = true;
      throw e;
    })
    .finally(() => {
      current = undefined;
      if(queued){queued=false;scheduleCopy();}
    });
  return current;
}
export function scheduleCopy() {
  clearTimeout(timer);
  if (!Number(preferences().copies)) return;
  timer = setTimeout(() => {
    void createCopy().catch(() => {});
  }, 2500);
}

import { type FileStorage } from '../infra/file-storage/file-storage.service';

/** Generated files live 24 hours (ADR-0018, security doc "Retention"). */
export const TMP_FILE_TTL_MS = 24 * 60 * 60 * 1000;

/** Folders of generated files: report card PDFs (single-card cache and class PDFs), exports. */
export const TMP_FOLDERS = ['tmp/pdf', 'tmp/exports'] as const;

/** Deletes generated files older than 24 hours. Returns how many were deleted. */
export async function expireTmpFiles(
  storage: FileStorage,
  now: Date = new Date(),
): Promise<number> {
  let deleted = 0;
  for (const folder of TMP_FOLDERS) {
    for (const file of await storage.list(folder)) {
      if (now.getTime() - file.modifiedAt.getTime() >= TMP_FILE_TTL_MS) {
        await storage.delete(file.key);
        deleted += 1;
      }
    }
  }
  return deleted;
}

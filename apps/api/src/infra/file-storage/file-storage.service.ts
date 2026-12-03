import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { Global, Injectable, Module } from '@nestjs/common';
import { EnvService } from '../../config/env.service';

/** `private/photos/<uuid>.webp` and the like (ADR-0018). No `..`, no absolute paths. */
const KEY_PATTERN = /^(private|public|tmp)\/[a-z]+\/[A-Za-z0-9-]+\.[a-z0-9]+$/;

/**
 * Local-disk storage behind a small interface so S3-compatible storage could replace it
 * (ADR-0018). File names are UUIDs; original names live only in the database.
 */
@Injectable()
export class FileStorage {
  private readonly root: string;

  constructor(env: EnvService) {
    this.root = resolve(env.get('STORAGE_DIR'));
  }

  private pathFor(key: string): string {
    if (!KEY_PATTERN.test(key)) throw new Error(`Invalid storage key: ${key}`);
    return resolve(this.root, key);
  }

  async put(key: string, data: Buffer): Promise<void> {
    const path = this.pathFor(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.pathFor(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(this.pathFor(key));
      return true;
    } catch {
      return false;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }
}

@Global()
@Module({ providers: [FileStorage], exports: [FileStorage] })
export class StorageModule {}

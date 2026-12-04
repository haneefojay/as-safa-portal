import { randomBytes } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { generatePassword, hashPassword, verifyPassword } from './password-hashing';

@Injectable()
export class PasswordService implements OnModuleInit {
  private dummy = '';

  /** Verified against when the Login ID is unknown, so timing does not reveal it (ADR-0005). */
  get dummyHash(): string {
    return this.dummy;
  }

  async onModuleInit(): Promise<void> {
    this.dummy = await hashPassword(randomBytes(16).toString('base64url'));
  }

  hash(password: string): Promise<string> {
    return hashPassword(password);
  }

  verify(hash: string, password: string): Promise<boolean> {
    return verifyPassword(hash, password);
  }

  generate(): string {
    return generatePassword();
  }
}

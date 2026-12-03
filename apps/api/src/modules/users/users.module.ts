import { Global, Module } from '@nestjs/common';
import { UserAccountsService } from './user-accounts.service';

@Global()
@Module({
  providers: [UserAccountsService],
  exports: [UserAccountsService],
})
export class UsersModule {}

import { Module } from '@nestjs/common';
import { SmsCoreModule } from '../sms/sms-core.module';
import { AnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';

/** SMS announcements to parents (BE-6.4). */
@Module({
  imports: [SmsCoreModule],
  controllers: [AnnouncementsController],
  providers: [AnnouncementsService],
})
export class AnnouncementsModule {}

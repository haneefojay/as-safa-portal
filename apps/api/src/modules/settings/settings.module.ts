import { Global, Module } from '@nestjs/common';
import { GradeBandsService } from './grade-bands.service';
import {
  GradeBandsController,
  PublicSchoolController,
  SettingsController,
} from './settings.controllers';
import { SettingsService } from './settings.service';

/** Global: results, report cards, admins and SMS read settings and grade bands. */
@Global()
@Module({
  controllers: [SettingsController, GradeBandsController, PublicSchoolController],
  providers: [SettingsService, GradeBandsService],
  exports: [SettingsService, GradeBandsService],
})
export class SettingsModule {}

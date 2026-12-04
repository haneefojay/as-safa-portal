import { Module } from '@nestjs/common';
import { EnrollmentsModule } from '../enrollments/enrollments.module';
import { StudentsModule } from '../students/students.module';
import { TeachersModule } from '../teachers/teachers.module';
import { CredentialsVault } from './credentials-vault.service';
import { ImportCommitService } from './import-commit.service';
import { ImportStagingService } from './import-staging.service';
import { ImportTemplatesService } from './import-templates.service';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';

/** BE-3 bulk import (ADR-0012). */
@Module({
  imports: [StudentsModule, TeachersModule, EnrollmentsModule],
  controllers: [ImportsController],
  providers: [
    ImportTemplatesService,
    ImportStagingService,
    ImportsService,
    ImportCommitService,
    CredentialsVault,
  ],
})
export class ImportsModule {}

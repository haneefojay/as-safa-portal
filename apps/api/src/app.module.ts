import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ZodSerializerInterceptor, ZodValidationPipe } from 'nestjs-zod';
import { RequestContextMiddleware } from './common/http/request-context';
import { AppConfigModule } from './config/config.module';
import { AllExceptionsFilter } from './infra/http/all-exceptions.filter';
import { LoggingModule } from './infra/logging/logging.module';
import { PrismaModule } from './infra/prisma/prisma.module';
import { QueueModule } from './infra/queue/queue.module';
import { IdempotencyModule } from './infra/idempotency/idempotency.service';
import { RedisModule } from './infra/redis/redis.module';
import { StorageModule } from './infra/file-storage/file-storage.service';
import { AcademicModule } from './modules/academic/academic.module';
import { AdminsModule } from './modules/admins/admins.module';
import { AssignmentsModule } from './modules/assignments/assignments.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { ClassesModule } from './modules/classes/classes.module';
import { EnrollmentsModule } from './modules/enrollments/enrollments.module';
import { HealthModule } from './modules/health/health.module';
import { ImportsModule } from './modules/imports/imports.module';
import { MeModule } from './modules/me/me.module';
import { ParentLinksModule } from './modules/parent-links/parent-links.module';
import { PromotionModule } from './modules/promotion/promotion.module';
import { AnnouncementsModule } from './modules/announcements/announcements.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { NewsModule } from './modules/news/news.module';
import { EnquiriesModule } from './modules/enquiries/enquiries.module';
import { ReportCardsModule } from './modules/report-cards/report-cards.module';
import { ResultsModule } from './modules/results/results.module';
import { SettingsModule } from './modules/settings/settings.module';
import { SignaturesModule } from './modules/signatures/signatures.module';
import { SmsModule } from './modules/sms/sms.module';
import { StudentsModule } from './modules/students/students.module';
import { TeachersModule } from './modules/teachers/teachers.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    AppConfigModule,
    LoggingModule,
    PrismaModule,
    RedisModule,
    QueueModule,
    StorageModule,
    IdempotencyModule,
    AuditModule,
    SettingsModule,
    SignaturesModule,
    AuthModule,
    UsersModule,
    HealthModule,
    AdminsModule,
    StudentsModule,
    TeachersModule,
    AcademicModule,
    ClassesModule,
    AssignmentsModule,
    EnrollmentsModule,
    MeModule,
    ImportsModule,
    ResultsModule,
    ReportCardsModule,
    SmsModule,
    ParentLinksModule,
    PromotionModule,
    AnnouncementsModule,
    JobsModule,
    NewsModule,
    EnquiriesModule,
  ],
  providers: [
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // After pino-http (LoggingModule), so req.id is set.
    consumer.apply(RequestContextMiddleware).forRoutes('*path');
  }
}

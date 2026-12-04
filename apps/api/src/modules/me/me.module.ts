import { Module } from '@nestjs/common';
import { AssignmentsModule } from '../assignments/assignments.module';
import { EnrollmentsModule } from '../enrollments/enrollments.module';
import { StudentsModule } from '../students/students.module';
import { TeachersModule } from '../teachers/teachers.module';
import { MeController } from './me.controller';

@Module({
  imports: [StudentsModule, TeachersModule, AssignmentsModule, EnrollmentsModule],
  controllers: [MeController],
})
export class MeModule {}

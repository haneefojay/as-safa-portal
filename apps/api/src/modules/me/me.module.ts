import { Module } from '@nestjs/common';
import { AssignmentsModule } from '../assignments/assignments.module';
import { StudentsModule } from '../students/students.module';
import { TeachersModule } from '../teachers/teachers.module';
import { MeController } from './me.controller';

@Module({
  imports: [StudentsModule, TeachersModule, AssignmentsModule],
  controllers: [MeController],
})
export class MeModule {}

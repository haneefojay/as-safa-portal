import { Module } from '@nestjs/common';
import { StudentsModule } from '../students/students.module';
import { TeachersModule } from '../teachers/teachers.module';
import { MeController } from './me.controller';

@Module({
  imports: [StudentsModule, TeachersModule],
  controllers: [MeController],
})
export class MeModule {}

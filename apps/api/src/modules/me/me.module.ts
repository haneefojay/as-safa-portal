import { Module } from '@nestjs/common';
import { StudentsModule } from '../students/students.module';
import { MeController } from './me.controller';

@Module({
  imports: [StudentsModule],
  controllers: [MeController],
})
export class MeModule {}

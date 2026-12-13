import { Global, Module } from '@nestjs/common';
import {
  HeadSignatureController,
  OwnSignatureController,
  TeacherSignatureController,
} from './signatures.controllers';
import { SignaturesService } from './signatures.service';

/** Global: report cards read the signatures to embed them (ADR-0021). */
@Global()
@Module({
  controllers: [OwnSignatureController, TeacherSignatureController, HeadSignatureController],
  providers: [SignaturesService],
  exports: [SignaturesService],
})
export class SignaturesModule {}

import { Global, Module } from '@nestjs/common';
import { ResultsLookup } from '../results/results-lookup';
import {
  AcademicContextController,
  SessionsController,
  TermsController,
} from './academic.controllers';
import { AcademicService } from './academic.service';

/** Global: every academic feature resolves the current session through AcademicService. */
@Global()
@Module({
  controllers: [SessionsController, TermsController, AcademicContextController],
  providers: [AcademicService, ResultsLookup],
  exports: [AcademicService, ResultsLookup],
})
export class AcademicModule {}

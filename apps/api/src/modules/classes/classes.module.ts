import { Module } from '@nestjs/common';
import { CatalogueService } from './catalogue.service';
import { ClassSubjectsService } from './class-subjects.service';
import {
  ClassesController,
  DepartmentsController,
  SubjectGroupsController,
  SubjectsController,
} from './classes.controllers';

@Module({
  controllers: [
    ClassesController,
    SubjectGroupsController,
    DepartmentsController,
    SubjectsController,
  ],
  providers: [CatalogueService, ClassSubjectsService],
  exports: [ClassSubjectsService],
})
export class ClassesModule {}

import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Request } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  enquiryCreateSchema,
  enquiryListQuerySchema,
  enquiryListSchema,
  enquiryReceivedSchema,
  enquirySchema,
  enquiryUpdateSchema,
} from '@asafa/shared';
import {
  type AuthContext,
  CurrentUser,
  Public,
  Roles,
} from '../../common/decorators/auth.decorators';
import { EnquiriesService } from './enquiries.service';

class EnquiryCreateDto extends createZodDto(enquiryCreateSchema) {}
class EnquiryReceivedDto extends createZodDto(enquiryReceivedSchema) {}
class EnquiryDto extends createZodDto(enquirySchema) {}
class EnquiryListQueryDto extends createZodDto(enquiryListQuerySchema) {}
class EnquiryListDto extends createZodDto(enquiryListSchema) {}
class EnquiryUpdateDto extends createZodDto(enquiryUpdateSchema) {}

/** BE-8.2: the website's admissions enquiry form. 5 per IP per hour; honeypot `website`. */
@ApiTags('public')
@Controller('public/enquiries')
export class PublicEnquiriesController {
  constructor(private readonly enquiries: EnquiriesService) {}

  @Public()
  @Post()
  @ApiOperation({ summary: 'Send an admissions enquiry to the school' })
  @ZodResponse({ status: 201, type: EnquiryReceivedDto })
  create(@Body() body: EnquiryCreateDto, @Req() req: Request): Promise<EnquiryReceivedDto> {
    return this.enquiries.create(body, req.ip);
  }
}

/** Admins read enquiries and mark them contacted or closed. */
@ApiTags('enquiries')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('enquiries')
export class EnquiriesController {
  constructor(private readonly enquiries: EnquiriesService) {}

  @Get()
  @ApiOperation({ summary: 'Enquiries, newest first; filter by status (NEW gives the count)' })
  @ZodResponse({ type: EnquiryListDto })
  list(@Query() query: EnquiryListQueryDto): Promise<EnquiryListDto> {
    return this.enquiries.list(query);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change the status (NEW, CONTACTED, CLOSED)' })
  @ZodResponse({ type: EnquiryDto })
  update(
    @CurrentUser() user: AuthContext,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: EnquiryUpdateDto,
  ): Promise<EnquiryDto> {
    return this.enquiries.update(user, id, body);
  }
}

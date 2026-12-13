import { Injectable } from '@nestjs/common';
import {
  type AcademicContext,
  type AcademicSession,
  AuditAction,
  AuditEntity,
  type CreateSessionRequest,
  ErrorCode,
  type ErrorDetail,
  type Paginated,
  type SessionListQuery,
  type SessionSummary,
  TERM_NAMES,
  TERM_NUMBERS,
  termDateProblems,
  type Term,
  toSkipTake,
  type UpdateSessionRequest,
  type UpdateTermRequest,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import {
  type AcademicSession as SessionRow,
  type Term as TermRow,
} from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { duplicateField } from '../users/user-accounts.service';
import {
  actorOf,
  fromDateString,
  fromDateStringOrNull,
  isUniqueViolation,
  toDateString,
  toDateStringOrNull,
} from './academic.util';

type Db = Tx | PrismaService;

export function toTerm(row: TermRow): Term {
  return {
    id: row.id,
    sessionId: row.sessionId,
    number: row.number,
    name: row.name,
    startDate: toDateStringOrNull(row.startDate),
    endDate: toDateStringOrNull(row.endDate),
    nextTermBegins: toDateStringOrNull(row.nextTermBegins),
    daysOpened: row.daysOpened,
    isActive: row.isActive,
  };
}

export function toSessionSummary(row: SessionRow): SessionSummary {
  return {
    id: row.id,
    name: row.name,
    startDate: toDateString(row.startDate),
    endDate: toDateString(row.endDate),
    status: row.status,
  };
}

function toSession(row: SessionRow & { terms: TermRow[] }): AcademicSession {
  return {
    ...toSessionSummary(row),
    terms: [...row.terms].sort((a, b) => a.number - b.number).map(toTerm),
  };
}

const withTerms = { terms: { orderBy: { number: 'asc' } } } as const;

function invalid(message: string, details: ErrorDetail[]): AppException {
  return new AppException(400, ErrorCode.VALIDATION_FAILED, message, details);
}

/**
 * Sessions, terms and the academic context (BE-2.1, ADR-0008). Also resolves "the current
 * session" for every other academic feature.
 */
@Injectable()
export class AcademicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: SessionListQuery): Promise<Paginated<AcademicSession>> {
    const [rows, total] = await Promise.all([
      this.prisma.academicSession.findMany({
        include: withTerms,
        orderBy: { startDate: 'desc' },
        ...toSkipTake(query),
      }),
      this.prisma.academicSession.count(),
    ]);
    return { items: rows.map(toSession), page: query.page, pageSize: query.pageSize, total };
  }

  /** Creates the session with First, Second and Third Term (dates filled in later). */
  async create(input: CreateSessionRequest): Promise<AcademicSession> {
    const clash = await this.prisma.academicSession.findUnique({ where: { name: input.name } });
    if (clash) throw duplicateField('name', `Session ${input.name} already exists.`);
    const row = await this.prisma.academicSession.create({
      data: {
        name: input.name,
        startDate: fromDateString(input.startDate),
        endDate: fromDateString(input.endDate),
        terms: {
          create: TERM_NUMBERS.map((number) => ({ number, name: TERM_NAMES[number] })),
        },
      },
      include: withTerms,
    });
    return toSession(row);
  }

  async update(id: string, input: UpdateSessionRequest): Promise<AcademicSession> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.academicSession.findUnique({ where: { id }, include: withTerms });
      if (!current) throw notFound();
      const merged = {
        startDate: input.startDate ?? toDateString(current.startDate),
        endDate: input.endDate ?? toDateString(current.endDate),
      };
      if (merged.startDate >= merged.endDate) {
        throw invalid('The session must start before it ends.', [
          { path: ['endDate'], message: 'The session must start before it ends.' },
        ]);
      }
      const problems = termDateProblems(merged, current.terms.map(toTerm));
      if (problems.length > 0) {
        throw invalid(
          'Term dates must stay inside the session. Change the term dates first.',
          problems.map((p) => ({ path: ['terms', p.number], message: p.message })),
        );
      }
      if (input.name !== undefined && input.name !== current.name) {
        const clash = await tx.academicSession.findUnique({ where: { name: input.name } });
        if (clash) throw duplicateField('name', `Session ${input.name} already exists.`);
      }
      const row = await tx.academicSession.update({
        where: { id },
        data: {
          name: input.name,
          startDate: fromDateString(merged.startDate),
          endDate: fromDateString(merged.endDate),
        },
        include: withTerms,
      });
      return toSession(row);
    });
  }

  async updateTerm(id: string, input: UpdateTermRequest): Promise<Term> {
    return this.prisma.$transaction(async (tx) => {
      const term = await tx.term.findUnique({
        where: { id },
        include: { session: { include: withTerms } },
      });
      if (!term) throw notFound();
      const was = toTerm(term);
      const changed: Term = {
        ...was,
        startDate: input.startDate === undefined ? was.startDate : input.startDate,
        endDate: input.endDate === undefined ? was.endDate : input.endDate,
        nextTermBegins:
          input.nextTermBegins === undefined ? was.nextTermBegins : input.nextTermBegins,
        daysOpened: input.daysOpened === undefined ? was.daysOpened : input.daysOpened,
      };
      if (term.isActive && (changed.startDate === null || changed.endDate === null)) {
        throw invalid('The active term must keep its dates.', [
          { path: ['startDate'], message: 'The active term must keep its dates.' },
        ]);
      }
      const terms = term.session.terms.map((t) => (t.id === id ? changed : toTerm(t)));
      const problems = termDateProblems(
        {
          startDate: toDateString(term.session.startDate),
          endDate: toDateString(term.session.endDate),
        },
        terms,
      );
      if (problems.length > 0) {
        throw invalid(
          problems[0]!.message,
          problems.map((p) => ({ path: ['terms', p.number], message: p.message })),
        );
      }
      const row = await tx.term.update({
        where: { id },
        data: {
          startDate: fromDateStringOrNull(changed.startDate),
          endDate: fromDateStringOrNull(changed.endDate),
          nextTermBegins: fromDateStringOrNull(changed.nextTermBegins),
          daysOpened: changed.daysOpened,
        },
      });
      return toTerm(row);
    });
  }

  /**
   * Makes this the one active term and its session CURRENT; the previous active term and any
   * other CURRENT session are switched off in the same transaction. Two activations at once:
   * the partial unique index lets one win and the other gets 409. Publications are untouched.
   */
  async activateTerm(auth: AuthContext, id: string): Promise<AcademicContext> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const term = await tx.term.findUnique({ where: { id } });
        if (!term) throw notFound();
        if (!term.startDate || !term.endDate) {
          throw new AppException(
            400,
            ErrorCode.TERM_DATES_MISSING,
            'Enter the start and end dates before making this the active term.',
          );
        }
        if (term.isActive) return;
        const previous = await tx.term.findFirst({ where: { isActive: true } });
        await tx.term.updateMany({
          where: { isActive: true, id: { not: id } },
          data: { isActive: false },
        });
        await tx.term.update({ where: { id }, data: { isActive: true } });
        await tx.academicSession.updateMany({
          where: { status: 'CURRENT', id: { not: term.sessionId } },
          data: { status: 'CLOSED' },
        });
        await tx.academicSession.update({
          where: { id: term.sessionId },
          data: { status: 'CURRENT' },
        });
        await this.audit.record(tx, {
          actor: actorOf(auth),
          action: AuditAction.TERM_ACTIVATED,
          entityType: AuditEntity.TERM,
          entityId: id,
          before: { activeTermId: previous?.id ?? null },
          after: { activeTermId: id, sessionId: term.sessionId },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppException(
          409,
          ErrorCode.CONFLICT,
          'Another term was made active at the same time. Refresh and try again.',
        );
      }
      throw error;
    }
    return this.context();
  }

  async context(): Promise<AcademicContext> {
    const [activeTerm, currentSession] = await Promise.all([
      this.prisma.term.findFirst({ where: { isActive: true } }),
      this.currentSession(this.prisma),
    ]);
    return {
      activeSession: currentSession ? toSessionSummary(currentSession) : null,
      activeTerm: activeTerm ? toTerm(activeTerm) : null,
    };
  }

  /** The CURRENT session (made current by activating one of its terms), or null. */
  currentSession(db: Db): Promise<SessionRow | null> {
    return db.academicSession.findFirst({ where: { status: 'CURRENT' } });
  }

  async requireCurrentSession(db: Db): Promise<SessionRow> {
    const session = await this.currentSession(db);
    if (!session) {
      throw new AppException(
        409,
        ErrorCode.NO_CURRENT_SESSION,
        'There is no current session. Make a term active first (Academics → Sessions).',
      );
    }
    return session;
  }

  /** The named session (404 if unknown), or the current one when none is named. */
  async resolveSession(db: Db, sessionId: string | undefined): Promise<SessionRow> {
    if (sessionId === undefined) return this.requireCurrentSession(db);
    const session = await db.academicSession.findUnique({ where: { id: sessionId } });
    if (!session) throw notFound();
    return session;
  }

  /** For request bodies: an unknown session is a validation error on that field, not a 404. */
  async requireSession(db: Db, sessionId: string, path = 'sessionId'): Promise<SessionRow> {
    const session = await db.academicSession.findUnique({ where: { id: sessionId } });
    if (!session)
      throw invalid('Unknown session.', [{ path: [path], message: 'Unknown session.' }]);
    return session;
  }
}

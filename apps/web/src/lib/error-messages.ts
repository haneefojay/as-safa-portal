import type { ErrorCode } from '@asafa/shared';
import { type ClientErrorCode, isApiError } from './api-client';

/**
 * Plain-English messages for every error code (ADR-0004). Typed as a full record, so adding a
 * code to `@asafa/shared` without a message here fails the typecheck.
 */
const MESSAGES: Record<ErrorCode | ClientErrorCode, string> = {
  VALIDATION_FAILED: 'Some details need fixing. Check the highlighted fields.',
  BAD_REQUEST: 'That request could not be processed. Check the details and try again.',
  UNAUTHENTICATED: 'Your session has ended. Log in again to continue.',
  FORBIDDEN: 'Your account is not allowed to do this.',
  NOT_FOUND: 'We could not find that. It may have been removed, or the link is wrong.',
  CONFLICT: 'This clashes with something that already exists. Refresh and try again.',
  LOCKED: 'This is locked and cannot be changed right now.',
  PAYLOAD_TOO_LARGE: 'That file is too large.',
  RATE_LIMITED: 'Too many attempts. Wait a few minutes, then try again.',
  INTERNAL_ERROR: 'Something went wrong on our side. Try again in a moment.',
  SERVICE_UNAVAILABLE: 'The portal is not responding right now. Try again in a few minutes.',
  INVALID_CREDENTIALS: 'Incorrect login details.',
  ACCOUNT_TEMPORARILY_LOCKED:
    'Too many attempts. Try again in 15 minutes or ask the school office.',
  PASSWORD_CHANGE_REQUIRED: 'Change your password to continue.',
  CSRF_REJECTED: 'This page is out of date. Refresh it and try again.',
  INVALID_CURRENT_PASSWORD: 'Your current password is not correct.',
  WEAK_PASSWORD: 'Choose a stronger password.',
  ADMIN_LIMIT_REACHED: 'The school already has the most Admin accounts allowed.',
  DUPLICATE_FIELD: 'That value is already used by someone else.',
  CANNOT_REVOKE_SELF: 'You cannot revoke your own account.',
  INVALID_FILE: 'That file cannot be used. Check its type and try again.',
  NO_CURRENT_SESSION: 'No current session is set. An Admin needs to set one first.',
  TERM_DATES_MISSING: 'Set the term dates first.',
  SUBJECT_HAS_RESULTS: 'This subject already has results, so it cannot be removed.',
  SUBJECT_GROUP_CONFLICT: 'A student can take only one subject from this group.',
  SUBJECTS_DERIVED_FOR_CLASS: 'Subjects for this class come from its subject list.',
  ASSIGNMENT_CONFLICT: 'Another teacher already teaches this subject in this class.',
  ENROLLMENT_HAS_RESULTS: 'This student already has results in this class.',
  IMPORT_EXPIRED: 'This import has expired. Upload the file again.',
  IMPORT_ALREADY_COMMITTED: 'This import has already been saved. Refresh to see the result.',
  IMPORT_NOTHING_TO_COMMIT: 'There are no valid rows to import. Fix the errors and upload again.',
  IMPORT_IN_PROGRESS: 'This import is being saved right now. Wait a moment, then refresh.',
  CREDENTIALS_ALREADY_DOWNLOADED:
    'The login details were already downloaded and can be downloaded only once. Reset a password from the person’s page.',
  CREDENTIALS_EXPIRED:
    'The login details are no longer available. Reset passwords from each person’s page.',
  RESULTS_LOCKED: 'These results are locked and cannot be changed right now.',
  STALE_ROW:
    'Someone changed some of these rows since you opened the page. Reload them and try again.',
  RESULTS_INCOMPLETE: 'Some scores or comments are still missing.',
  ALREADY_PUBLISHED: 'These results are already published.',
  NOT_PUBLISHED: 'These results are not published.',
  SMS_NOT_RETRYABLE: 'This text cannot be retried.',
  ADMISSION_NUMBER_REQUIRED: "Enter your child's Admission Number to see the results.",
  NO_VALID_PHONE: "The parent's phone number is not a valid mobile number. Correct it first.",
  RECIPIENTS_CHANGED: 'The number of parents changed since the preview. Check it and send again.',
  DUPLICATE_ANNOUNCEMENT: 'This message was sent a few minutes ago.',
  NO_RECIPIENTS: 'No parent has a valid phone number, so there is no one to text.',
  PROMOTION_APPLIED: 'The rollover has already applied this decision, so it cannot change.',
  PROMOTION_DECISIONS_MISSING: 'Some students have no decision yet. Record them all first.',
  ROLLOVER_CONFLICT: 'Some students need attention before the rollover. Check the preview.',
  NEWS_IS_PUBLISHED: 'Unpublish this post before deleting it.',
  IDEMPOTENCY_KEY_REQUIRED: 'Something went wrong on our side. Refresh the page and try again.',
  IDEMPOTENCY_KEY_REUSED: 'This page is out of date. Refresh it and try again.',
  NETWORK_ERROR: 'Could not reach the server. Check your internet connection and try again.',
  UNEXPECTED_RESPONSE: 'Something went wrong on our side. Try again in a moment.',
};

/**
 * Codes whose API message is written for this exact case (which field, which limit), so it is
 * more useful than our general sentence. Everything else uses MESSAGES, so a status-only or
 * technical message never reaches the user.
 */
const PREFER_API_MESSAGE = new Set<string>([
  'VALIDATION_FAILED',
  'BAD_REQUEST',
  'CONFLICT',
  'LOCKED',
  'DUPLICATE_FIELD',
  'WEAK_PASSWORD',
  'INVALID_FILE',
  'SUBJECT_GROUP_CONFLICT',
  'ASSIGNMENT_CONFLICT',
  'ENROLLMENT_HAS_RESULTS',
  'SUBJECT_HAS_RESULTS',
  'IMPORT_NOTHING_TO_COMMIT',
  'CREDENTIALS_ALREADY_DOWNLOADED',
  // BE-4: the API says why (published or term closed) and how many students are incomplete.
  'RESULTS_LOCKED',
  'RESULTS_INCOMPLETE',
  'ALREADY_PUBLISHED',
  // BE-6: says whether to correct the number and resend the link.
  'SMS_NOT_RETRYABLE',
  // BE-6.4: says the new count, or how long ago the same text went out.
  'RECIPIENTS_CHANGED',
  'DUPLICATE_ANNOUNCEMENT',
  // BE-7: says how many students are missing a decision or need attention.
  'PROMOTION_DECISIONS_MISSING',
  'ROLLOVER_CONFLICT',
]);

const FALLBACK = MESSAGES.INTERNAL_ERROR;

function isKnownCode(code: string): code is keyof typeof MESSAGES {
  return Object.hasOwn(MESSAGES, code);
}

/** The message to show a person for any thrown value. */
export function friendlyMessage(error: unknown): string {
  if (!isApiError(error)) return FALLBACK;
  if (PREFER_API_MESSAGE.has(error.code) && error.message.trim() !== '') return error.message;
  if (isKnownCode(error.code)) return MESSAGES[error.code];
  return error.message.trim() || FALLBACK;
}

export function messageForCode(code: ErrorCode | ClientErrorCode): string {
  return MESSAGES[code];
}

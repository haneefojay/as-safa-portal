import { parentLinkUrl, renderSmsTemplate } from '@asafa/shared';

/**
 * The results text for one student (ADR-0013/0020): `sms.resultsTemplate` ("ready") or
 * `sms.resultsUpdatedTemplate` ("updated") with `{firstName}`, `{term}` and `{link}` filled in,
 * GSM-safe. `origin` is env `APP_ORIGIN`, the web app that serves `/r/:token`.
 */
export function resultsMessage(
  template: string,
  values: { firstName: string; termName: string; token: string; origin: string },
): string {
  return renderSmsTemplate(template, {
    firstName: values.firstName,
    term: values.termName,
    link: parentLinkUrl(values.origin, values.token),
  });
}

/**
 * Parent results SMS arrive with BE-6. Until then the publish dialogs still record "Text parents"
 * (it is audited and BE-6.3 reads the same flag) but say that no text goes out yet. Set to true
 * in BE-6.3 / FE-6, and remove this flag once SMS is always on.
 */
export const RESULTS_SMS_LIVE = false;

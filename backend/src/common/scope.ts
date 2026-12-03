/**
 * Scope key for data built once from a public archive and shared by every user.
 *
 * A platform account and a player profile are either owned (`scopeKey` /
 * `scope` = the owner id) or shared (`shared`). Shared rows have no
 * `userId`, so the data is never tagged to an account: a rival's imported
 * games and the bot built from them are read by every user and written once.
 */
export const SHARED_SCOPE = 'shared';

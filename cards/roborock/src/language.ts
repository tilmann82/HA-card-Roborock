/** True for "en" and "en-*" (ADR 0009): the only language besides German in config errors and editor texts. */
export const isEnglish = (language: string | undefined): boolean =>
  /^en(-|$)/i.test(language ?? "");

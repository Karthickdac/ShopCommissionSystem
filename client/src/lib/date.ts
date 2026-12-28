/** Today in India (IST) as YYYY-MM-DD — market entries start before dawn. */
export const istToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

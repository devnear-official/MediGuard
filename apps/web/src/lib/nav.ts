/** Only same-site /app paths are allowed as redirect targets (prevents open redirects). */
export const safeNext = (n: string | null) => (n && /^\/app(\/[\w\-./?=&%]*)?$/.test(n) ? n : "/app");

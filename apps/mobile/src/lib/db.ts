/** Throws the Supabase error (if any) and returns non-null data. */
export function unwrap<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}

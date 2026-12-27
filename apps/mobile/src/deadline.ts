/** Rejects when a cloud operation takes too long: Firestore itself waits for a connection without an end. */
export async function deadline<T>(operation: Promise<T>, ms = 12_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([operation, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('cloud/timeout')), ms); })]); }
  finally { clearTimeout(timer); }
}

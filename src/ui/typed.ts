import { useEffect, useRef } from 'react';

const fields = new Set<object>();

/**
 * Whether words that are saved nowhere stand in a field of an open page. Then nothing from outside the app may close it. Letters and answers are
 * not among them: they are kept as drafts while they are written.
 */
export const somethingTyped = () => fields.size > 0;

/** For the shared text fields. Call the function it returns when the person types. */
export function useTyped(text: string | undefined, counts = true) {
  const typed = useRef(false);
  useEffect(() => {
    if (!counts || !typed.current || !text) return;
    const field = {};
    fields.add(field);
    return () => void fields.delete(field);
  }, [counts, text]);
  return () => void (typed.current = true);
}

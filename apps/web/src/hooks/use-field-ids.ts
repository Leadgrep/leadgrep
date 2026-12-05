import { useId } from "react";

/**
 * Unique element ids for one form instance. Next.js keeps recently visited pages mounted (hidden)
 * with Cache Components, so two forms can be in the document at once; fixed ids such as "name"
 * would collide and send label clicks and screen readers to the hidden form.
 */
export function useFieldIds(): (name: string) => string {
  const prefix = useId();
  return (name) => `${prefix}${name}`;
}

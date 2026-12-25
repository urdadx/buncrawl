import { decodeHTMLAttribute } from "entities";

/**
 * HTMLRewriter returns attribute values as written in the source. This decodes character references
 * by the attribute rules browsers use, so the plain `&copy=` in `?a=1&copy=2` stays intact.
 */
export function readAttribute(element: HTMLRewriterTypes.Element, name: string): string | null {
  const value = element.getAttribute(name);
  return value === null ? null : decodeHTMLAttribute(value);
}

/** Writes a decoded value. HTMLRewriter escapes only quotes, so ampersands are escaped here. */
export function writeAttribute(element: HTMLRewriterTypes.Element, name: string, value: string) {
  element.setAttribute(name, escapeAmpersands(value));
}

export function escapeAmpersands(value: string): string {
  return value.replaceAll("&", "&amp;");
}

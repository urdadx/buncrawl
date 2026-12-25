import { isIP } from "node:net";

/**
 * The key playground limits count a request against: its IPv4 address, or its IPv6 /64, since one
 * visitor usually holds a whole /64. Only `header` is trusted, and only its last value: proxies
 * append the address they saw, so anything before it can be made up by the visitor.
 */
export function visitorKey(
  request: Request,
  connectionAddress: string | undefined,
  header?: string,
): string {
  const forwarded = header ? request.headers.get(header)?.split(",").at(-1)?.trim() : undefined;
  const address = forwarded && isIP(forwarded) !== 0 ? forwarded : connectionAddress;
  if (!address || isIP(address) === 0) return "unknown";
  return isIP(address) === 4 ? address : ipv6Key(address);
}

function ipv6Key(address: string): string {
  // The URL parser normalizes every spelling of an IPv6 address; it does not accept zone IDs.
  const normalized = new URL(`http://[${address.split("%", 1)[0]}]`).hostname.slice(1, -1);
  const [left = "", right] = normalized.split("::");
  const head = left ? left.split(":") : [];
  const tail = right ? right.split(":") : [];
  const groups = [...head, ...Array<string>(8 - head.length - tail.length).fill("0"), ...tail];
  if (groups.slice(0, 5).every((group) => group === "0") && groups[5] === "ffff") {
    const [high, low] = [parseInt(groups[6]!, 16), parseInt(groups[7]!, 16)];
    return [high >> 8, high & 255, low >> 8, low & 255].join(".");
  }
  return `${groups.slice(0, 4).join(":")}::/64`;
}

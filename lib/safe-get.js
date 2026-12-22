// Opens a web page somebody pasted, safely. Server only.
//
// The server sits inside a private network and strangers choose the address,
// so this refuses anything that is not a public website: other protocols and
// ports, and every private or internal address. The check is made on the
// address that is really being connected to, at every redirect, so a public
// name that points somewhere private is refused too.

import { lookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

const MOST_REDIRECTS = 6;
const MOST_BYTES = 2_000_000;
const AGENT = "PlanIt/1.0 (link preview; +https://plan-it-mu-ten.vercel.app)"; // we say who we are

const closed = new BlockList();
for (const [address, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
]) closed.addSubnet(address, bits, "ipv4");
// Only 2000::/3 is the public IPv6 internet. Inside it, these still are not
// (the last two carry an IPv4 address in disguise).
const open6 = new BlockList();
open6.addSubnet("2000::", 3, "ipv6");
for (const [address, bits] of [["2001:db8::", 32], ["2001::", 23], ["2002::", 16]]) closed.addSubnet(address, bits, "ipv6");

export function isPublicAddress(address) {
  const family = isIP(address);
  if (family === 4) return !closed.check(address, "ipv4");
  if (family === 6) return open6.check(address, "ipv6") && !closed.check(address, "ipv6");
  return false;
}

// Looks a name up like Node does, but gives back public addresses only.
function publicLookup(host, options, done) {
  lookup(host, { all: true }, (error, found) => {
    if (error) return done(error);
    const usable = found.filter((entry) => isPublicAddress(entry.address));
    if (usable.length === 0 || usable.length !== found.length) return done(new Error(`${host} is not a public address`));
    if (options.all) return done(null, usable);
    done(null, usable[0].address, usable[0].family);
  });
}

function checkUrl(address) {
  const url = new URL(address);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Not a web address");
  if (url.username || url.password) throw new Error("Not a plain web address");
  if (url.port && !["80", "443"].includes(url.port)) throw new Error("Not a usual web port");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host)) throw new Error("Not a public address");
  return url;
}

function request(url, signal, headers) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const asked = client.get(url, {
      lookup: publicLookup, signal, agent: false,
      headers: { "User-Agent": AGENT, Accept: "text/html,application/xhtml+xml,application/json;q=0.9,image/*;q=0.8,*/*;q=0.5", "Accept-Language": "en", "Accept-Encoding": "gzip, deflate, br", ...headers },
    }, resolve);
    asked.on("error", reject);
  });
}

// Reads the answer, unpacked, up to a limit. A longer page is cut there.
async function readBody(response, most) {
  const packing = String(response.headers["content-encoding"] || "").toLowerCase();
  const unpack = packing === "gzip" ? createGunzip() : packing === "br" ? createBrotliDecompress() : packing === "deflate" ? createInflate() : null;
  const stream = unpack ? response.pipe(unpack) : response;
  if (unpack) response.on("error", (error) => unpack.destroy(error));
  const parts = [];
  let size = 0;
  for await (const part of stream) {
    parts.push(part);
    size += part.length;
    if (size >= most) break;
  }
  response.destroy();
  return Buffer.concat(parts).subarray(0, most);
}

// Opens an address and follows its redirects.
//   ms           give up after this long, everything included
//   stopAt       (url) => true to stop at an address without opening it; used
//                for short links, where only the full address is wanted
// Returns { url, status, type, body }: the address it ended on, and what was there.
export async function safeGet(address, { ms = 7000, stopAt = () => false, most = MOST_BYTES } = {}) {
  const signal = AbortSignal.timeout(ms);
  let url = checkUrl(address);
  for (let hop = 0; hop <= MOST_REDIRECTS; hop++) {
    if (stopAt(url)) return { url: url.href, status: 0, type: "", body: Buffer.alloc(0) };
    const response = await request(url, signal);
    const next = response.headers.location;
    if (response.statusCode >= 300 && response.statusCode < 400 && next) {
      response.destroy();
      url = checkUrl(new URL(next, url).href);
      continue;
    }
    const type = String(response.headers["content-type"] || "").toLowerCase();
    return { url: url.href, status: response.statusCode, type, body: await readBody(response, most) };
  }
  throw new Error("Too many redirects");
}

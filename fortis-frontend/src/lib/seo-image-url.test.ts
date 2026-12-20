import assert from "node:assert/strict";
import { toSeoImageUrl } from "@/lib/seo";
import { toAbsoluteUrl } from "@/lib/site";

const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
process.env.NEXT_PUBLIC_SITE_URL = "https://www.fortisniche.com";

const ABSOLUTE_CATALOG =
  "https://yfqnwtilppzwtvgonukm.supabase.co/storage/v1/object/public/catalog/products/baron-filou-lete-du-baron/Lete-du-Baron.png";
const RELATIVE_TRAIL = "/Trail/Baron-Filou.webp";
const MALFORMED = `https://www.fortisniche.com/${ABSOLUTE_CATALOG}`;
const ROOTED_MALFORMED = `/${ABSOLUTE_CATALOG}`;

assert.equal(toAbsoluteUrl(ABSOLUTE_CATALOG), ABSOLUTE_CATALOG);
assert.equal(
  toAbsoluteUrl(RELATIVE_TRAIL),
  "https://www.fortisniche.com/Trail/Baron-Filou.webp"
);
assert.equal(
  toAbsoluteUrl("Trail/Baron-Filou.webp"),
  "https://www.fortisniche.com/Trail/Baron-Filou.webp"
);
assert.equal(toAbsoluteUrl(MALFORMED), ABSOLUTE_CATALOG);
assert.equal(toAbsoluteUrl(ROOTED_MALFORMED), ABSOLUTE_CATALOG);
assert.equal(
  toAbsoluteUrl(`https://www.fortisniche.com${ROOTED_MALFORMED}`),
  ABSOLUTE_CATALOG
);

const absoluteSeo = toSeoImageUrl(ABSOLUTE_CATALOG);
assert.equal(absoluteSeo.startsWith("https://www.fortisniche.com/_next/image?"), true);
assert.equal(absoluteSeo.includes("https://www.fortisniche.com/https://"), false);
assert.equal(
  new URL(absoluteSeo).searchParams.get("url"),
  ABSOLUTE_CATALOG
);
assert.equal(new URL(absoluteSeo).searchParams.get("w"), "1200");
assert.equal(new URL(absoluteSeo).searchParams.get("q"), "75");

const relativeSeo = toSeoImageUrl(RELATIVE_TRAIL);
assert.equal(
  new URL(relativeSeo).searchParams.get("url"),
  RELATIVE_TRAIL
);
assert.equal(
  relativeSeo.startsWith("https://www.fortisniche.com/_next/image?"),
  true
);

const malformedSeo = toSeoImageUrl(MALFORMED);
assert.equal(new URL(malformedSeo).searchParams.get("url"), ABSOLUTE_CATALOG);
assert.equal(malformedSeo.includes("/https://"), false);
assert.equal(toSeoImageUrl(absoluteSeo), absoluteSeo);

if (prevSiteUrl === undefined) {
  delete process.env.NEXT_PUBLIC_SITE_URL;
} else {
  process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
}

console.log("seo image url tests passed");

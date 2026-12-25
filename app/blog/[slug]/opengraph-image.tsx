// Keeps the pre-route-group URL (/blog/[slug]/opengraph-image) alive for links already
// shared and for Article schema. Pages link the hashed copy inside (site)/.
export { default, size, contentType, generateStaticParams } from "@/app/(site)/blog/[slug]/opengraph-image";

export const dynamicParams = false;

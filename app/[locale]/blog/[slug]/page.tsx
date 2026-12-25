import type { Metadata } from "next";
import { notFound } from "next/navigation";
import BlogPostBody from "@/components/BlogPostBody";
import { getPostBySlug, getAllSlugs, hasTranslation, isNoindexPost, translatedLocales } from "@/lib/blog";
import { SITE_URL } from "@/lib/constants";
import { postLanguagesMap, PREFIXED_LOCALES, type Locale } from "@/lib/i18n";

// Only real translations are built. Untranslated URLs redirect to the English
// post (next.config.ts); anything else is a static 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return PREFIXED_LOCALES.flatMap((locale) =>
    getAllSlugs().filter((slug) => hasTranslation(slug, locale)).map((slug) => ({ locale, slug }))
  );
}

export async function generateMetadata({ params }: PageProps<"/[locale]/blog/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  try {
    const post = getPostBySlug(slug, locale);
    const url = `${SITE_URL}/${locale}/blog/${slug}`;
    const metaTitle = post.seoTitle ?? post.title;
    return {
      title: { absolute: metaTitle },
      description: post.description,
      authors: [{ name: post.author }],
      openGraph: { type: "article", title: metaTitle, description: post.description, publishedTime: post.date, modifiedTime: post.updated ?? post.date, authors: [post.author], url, locale },
      twitter: { card: "summary_large_image", title: metaTitle, description: post.description },
      robots: isNoindexPost(slug) ? { index: false, follow: true } : undefined,
      alternates: {
        canonical: url,
        languages: postLanguagesMap(SITE_URL, slug, translatedLocales(slug)),
        types: { "text/markdown": [{ url: `${url}.md`, title: "Markdown version" }] },
      },
    };
  } catch {
    return {};
  }
}

export default async function LocaleBlogPostPage({ params }: PageProps<"/[locale]/blog/[slug]">) {
  const { locale, slug } = await params;
  let post;
  try {
    post = getPostBySlug(slug, locale);
  } catch {
    notFound();
  }
  return <BlogPostBody post={post} locale={locale as Locale} />;
}

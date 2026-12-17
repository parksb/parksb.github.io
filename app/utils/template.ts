import { Document } from "@simpesys/core";
import vento from "vento";
import { SITE_TITLE } from "./consts.ts";
import { minifyHtml } from "./minify.ts";
import {
  alternatesOf,
  feedHrefOf,
  homeHrefOf,
  type Locale,
  localeOf,
  ogLocaleOf,
  urlOf,
} from "./i18n.ts";
import {
  description,
  isoTimestamp,
  jsonLd,
  pageTitle,
  thumbnail,
  title,
} from "./metadata.ts";

const dirname = new URL(".", import.meta.url).pathname;

const ventoEnv = vento();
const STYLE_PLACEHOLDER = "<style data-template-styles></style>";

export enum Template {
  Index = "index",
  Article = "article",
  Work = "work",
}

export const mapTemplate = (document: Document): Template => {
  if (document.filename.includes("article/")) {
    return Template.Article;
  }

  if (document.filename.includes("work/")) {
    return Template.Work;
  }

  return Template[document.filename as keyof typeof Template] || Template.Index;
};

export const render = async (
  document: Document,
  template: Template,
  styleTag: string,
) => {
  const ventoTemplate = await ventoEnv.load(
    `${dirname}/../templates/${template}.vto`,
  );

  const lang = localeOf(document.filename);
  const html = content(document);
  const docAlternates = alternatesOf(document);
  const ogAlternateLocales = docAlternates
    .filter((alt) => alt.hreflang !== lang && alt.hreflang !== "x-default")
    .map((alt) => ogLocaleOf(alt.hreflang as Locale));

  const result = await ventoTemplate({
    title: escapeHtml(title(document)),
    pageTitle: escapeHtml(pageTitle(document)),
    siteName: escapeHtml(SITE_TITLE[lang]),
    content: html,
    description: escapeHtml(description(document)),
    url: escapeHtml(urlOf(document.filename)),
    thumbnail: escapeHtml(thumbnail(document)),
    publishedTime: isoTimestamp(document.createdAt),
    modifiedTime: isoTimestamp(document.updatedAt),
    hasKatex: html.includes('class="katex'),
    lang,
    ogLocale: ogLocaleOf(lang),
    ogAlternateLocales,
    homeHref: homeHrefOf(document.filename),
    feedHref: feedHrefOf(lang),
    feedTitle: lang === "ko"
      ? "박성범 Simon Park (최근 글)"
      : "Simon Park (Recently published articles)",
    alternates: docAlternates,
    jsonLd: jsonLd(document),
  });

  const minified = minifyHtml(result.content);
  if (!minified.includes(STYLE_PLACEHOLDER)) {
    throw new Error(`Missing template styles placeholder in ${template}.vto`);
  }

  return minified.replace(STYLE_PLACEHOLDER, () => styleTag);
};

const content = (document: Document) => {
  const timeTag = document.createdAt
    ? (() => {
      const isoDate = document.createdAt.toZonedDateTimeISO("Asia/Seoul")
        .toPlainDate().toString();
      return `<time datetime="${isoDate}">${isoDate.replace(/-/g, ".")}</time>`;
    })()
    : "";

  let html = document.html
    .replace(/<!--\s*section:(\w+)\s*-->/g, '<section class="$1">')
    .replace(/<!--\s*\/section:\w+\s*-->/g, "</section>");

  const template = mapTemplate(document);

  if (
    timeTag && (template === Template.Article || template === Template.Work)
  ) {
    const hasH2 = /<h2[^>]*>/.test(html);

    if (hasH2) {
      html = html.replace(/(<\/h2>)/, ` ${timeTag}$1`);
    } else {
      html = html.replace(/(<\/h1>)/, ` ${timeTag}$1`);
    }
  }

  // Ensure the first image in each page is not lazy-loaded (markdown-it plugin skip_count is shared across documents)
  html = html.replace(/<img\b[^>]*>/, (imgTag, offset: number) => {
    let updated = imgTag.replace(/\s+loading="lazy"/i, "");
    if (
      (template === Template.Article || template === Template.Work) &&
      offset < 2000 &&
      !/\bfetchpriority=/i.test(updated)
    ) {
      updated = updated.replace("<img", '<img fetchpriority="high"');
    }
    return updated;
  });

  return html;
};

const escapeHtml = (str: string): string =>
  str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

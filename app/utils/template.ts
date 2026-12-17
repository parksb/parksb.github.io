import { Document } from "@simpesys/core";
import vento from "vento";
import { THUMBNAIL_BASE_URL } from "./consts.ts";
import { minifyHtml } from "./minify.ts";
import { alternatesOf, homeHrefOf, localeOf, urlOf } from "./i18n.ts";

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

  const html = content(document);

  const result = await ventoTemplate({
    title: title(document),
    content: html,
    description: description(document),
    url: urlOf(document.filename),
    thumbnail: thumbnail(document),
    date: date(document),
    hasKatex: html.includes('class="katex'),
    lang: localeOf(document.filename),
    homeHref: homeHrefOf(document.filename),
    alternates: alternatesOf(document),
  });

  const minified = minifyHtml(result.content);
  if (!minified.includes(STYLE_PLACEHOLDER)) {
    throw new Error(`Missing template styles placeholder in ${template}.vto`);
  }

  return minified.replace(STYLE_PLACEHOLDER, () => styleTag);
};

const title = (document: Document) => {
  return document.title
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
};

const content = (document: Document) => {
  const timeTag = document.createdAt
    ? (() => {
      const isoDate = document.createdAt.toZonedDateTimeISO("Asia/Seoul")
        .toPlainDate().toString();
      return `<time datetime="${isoDate}">${isoDate.replace(/-/g, ".")}</time>`;
    })()
    : "";

  let content = document.html
    .replace(/<!--\s*section:(\w+)\s*-->/g, '<section class="$1">')
    .replace(/<!--\s*\/section:\w+\s*-->/g, "</section>");

  const template = mapTemplate(document);
  if (
    timeTag && (template === Template.Article || template === Template.Work)
  ) {
    const hasH2 = /<h2[^>]*>/.test(content);
    if (hasH2) {
      content = content.replace(/(<\/h2>)/, ` ${timeTag}$1`);
    } else {
      content = content.replace(/(<\/h1>)/, ` ${timeTag}$1`);
    }
  }

  // Ensure the first image in each page is not lazy-loaded (markdown-it plugin skip_count is shared across documents)
  content = content.replace(/<img\b[^>]*>/, (imgTag, offset: number) => {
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

  return content;
};

export const description = (document: Document) => {
  const bodyHtml = document.html
    .replace(/<h[12][^>]*>.*?<\/h[12]>/g, "")
    .replace(/<div class="table-of-contents">.*?<\/div>/gs, "");

  const plainText = bodyHtml.replace(/<[^>]*>/g, "").replace(/\s+/g, " ")
    .trim();

  return `${plainText.slice(0, 300)}...`;
};

const date = (document: Document) => {
  return document.createdAt
    ?.toZonedDateTimeISO("Asia/Seoul")
    .toPlainDate()
    .toString();
};

const thumbnail = (document: Document) => {
  const h2Match = document.markdown.match(/^##\s+(.+)$/m);
  const subtitle = h2Match?.[1]?.trim();

  const encodedTitle = encodeURIComponent(title(document));
  const encodedSubtitle = subtitle ? encodeURIComponent(subtitle) : "";

  const dateISO = date(document);
  const encodedDate = dateISO ? encodeURIComponent(dateISO) : "";

  const template = mapTemplate(document);
  if (template === Template.Index) {
    return `${THUMBNAIL_BASE_URL}?title=%EB%B0%95%EC%84%B1%EB%B2%94%20Simon%20Park&subtitle=%E2%80%95%20parksb.github.io`;
  } else if (template === Template.Article || template === Template.Work) {
    return `${THUMBNAIL_BASE_URL}?title=${encodedTitle}&subtitle=${encodedSubtitle}&date=${encodedDate}`;
  }

  return "";
};

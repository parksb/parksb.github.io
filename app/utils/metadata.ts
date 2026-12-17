import type { Document, DocumentDict } from "@simpesys/core";
import {
  AUTHOR_SAME_AS,
  BASE_URL,
  SITE_DESCRIPTION,
  SITE_TITLE,
  THUMBNAIL_BASE_URL,
} from "./consts.ts";
import {
  alternatesOf,
  DEFAULT_LOCALE,
  feedHrefOf,
  type Locale,
  localeOf,
  urlOf,
} from "./i18n.ts";

const isArticle = (document: Document) =>
  document.filename.includes("article/");

const isWork = (document: Document) => document.filename.includes("work/");

const isIndex = (document: Document) =>
  !isArticle(document) && !isWork(document);

export const title = (document: Document) =>
  decodeHtmlEntities(
    document.title
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  );

export const subtitle = (document: Document) =>
  document.markdown.match(/^##\s+(.+)$/m)?.[1]?.trim() ?? "";

export const pageTitle = (document: Document) => {
  const lang = localeOf(document.filename);
  if (isIndex(document)) {
    return SITE_TITLE[lang];
  }

  const docTitle = title(document);
  const docSubtitle = subtitle(document);

  return docSubtitle ? `${docTitle}: ${docSubtitle}` : docTitle;
};

export const description = (document: Document) => {
  const lang = localeOf(document.filename);

  if (isIndex(document)) {
    return SITE_DESCRIPTION[lang];
  }

  const bodyHtml = document.html
    .replace(/<h[12][^>]*>.*?<\/h[12]>/gs, "")
    .replace(/<div class="table-of-contents">.*?<\/div>/gs, "")
    .replace(/<pre\b[^>]*>.*?<\/pre>/gs, " ")
    .replace(/<table\b[^>]*>.*?<\/table>/gs, " ")
    .replace(/<section class="footnotes">.*?<\/section>/gs, "")
    .trim()
    .replace(
      /^<p>(?:KO|<a[^>]*>KO<\/a>)\s*\|\s*(?:EN|<a[^>]*>EN<\/a>)(?:[^<]|<a[^>]*>[^<]*<\/a>)*<\/p>\s*/i,
      "",
    )
    .replace(/<p>\s*<img\b[^>]*>\s*(?:<em>.*?<\/em>\s*)?<\/p>/gs, " ");

  let plainText = stripHtmlToText(bodyHtml);

  if (!plainText) {
    const fallbackCaption = stripHtmlToText(
      document.html.replace(/<h[12][^>]*>.*?<\/h[12]>/gs, ""),
    );

    plainText =
      [subtitle(document), fallbackCaption].filter(Boolean).join(" — ") ||
      title(document);
  }

  return truncateDescription(plainText, 155);
};

export const isoTimestamp = (instant?: Temporal.Instant) => {
  return instant
    ?.toZonedDateTimeISO("Asia/Seoul")
    .toString({ timeZoneName: "never", fractionalSecondDigits: 0 });
};

export const thumbnail = (document: Document) => {
  const docSubtitle = subtitle(document);
  const encodedTitle = encodeURIComponent(title(document));
  const encodedSubtitle = docSubtitle ? encodeURIComponent(docSubtitle) : "";

  const dateISO = plainDate(document);
  const encodedDate = dateISO ? encodeURIComponent(dateISO) : "";

  if (isIndex(document)) {
    return `${THUMBNAIL_BASE_URL}?title=%EB%B0%95%EC%84%B1%EB%B2%94%20Simon%20Park&subtitle=%E2%80%95%20parksb.github.io`;
  } else if (isArticle(document) || isWork(document)) {
    return `${THUMBNAIL_BASE_URL}?title=${encodedTitle}&subtitle=${encodedSubtitle}&date=${encodedDate}`;
  }

  return "";
};

export const jsonLd = (document: Document): string => {
  const lang = localeOf(document.filename);
  const author = {
    "@type": "Person",
    "@id": `${BASE_URL}/#person`,
    name: "Simon Park",
    alternateName: "박성범",
    url: `${BASE_URL}/`,
    sameAs: [...AUTHOR_SAME_AS],
  };

  if (isIndex(document)) {
    const graph = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebSite",
          "@id": `${BASE_URL}/#website`,
          name: SITE_TITLE[lang],
          url: `${BASE_URL}/`,
          description: SITE_DESCRIPTION[lang],
          inLanguage: ["ko", "en"],
          author: { "@id": `${BASE_URL}/#person` },
        },
        {
          ...author,
          jobTitle: "Frontend Platform Engineer",
          image: `${BASE_URL}/images/avatar.jpg`,
          description: SITE_DESCRIPTION[lang],
        },
      ],
    };
    return serializeJsonLd(graph);
  }

  if (isArticle(document)) {
    const published = isoTimestamp(document.createdAt);
    if (!published) return "";

    const modified = isoTimestamp(document.updatedAt);
    const docSubtitle = subtitle(document);
    const docUrl = urlOf(document.filename);

    const schema = {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: title(document),
      ...(docSubtitle ? { alternativeHeadline: docSubtitle } : {}),
      description: description(document),
      image: thumbnail(document),
      datePublished: published,
      ...(modified ? { dateModified: modified } : {}),
      author,
      publisher: {
        "@type": "Person",
        "@id": `${BASE_URL}/#person`,
        name: "Simon Park",
        alternateName: "박성범",
        url: `${BASE_URL}/`,
      },
      mainEntityOfPage: {
        "@type": "WebPage",
        "@id": docUrl,
      },
      url: docUrl,
      inLanguage: lang,
    };

    return serializeJsonLd(schema);
  }

  return "";
};

export const sitemap = (documents: DocumentDict) => {
  const urls = Object.values(documents).map((doc) => {
    const loc = urlOf(doc.filename);

    const lastmod = doc.updatedAt
      ?.toZonedDateTimeISO("Asia/Seoul")
      .toPlainDate()
      .toString();

    const alternateLinks = alternatesOf(doc)
      .map(
        (alt) =>
          `<xhtml:link rel="alternate" hreflang="${
            escapeXml(alt.hreflang)
          }" href="${escapeXml(alt.href)}" />`,
      )
      .join("");

    return `<url><loc>${escapeXml(loc)}</loc>${
      lastmod ? `<lastmod>${lastmod}</lastmod>` : ""
    }${alternateLinks}</url>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9 http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">
${urls.join("\n")}
</urlset>`;
};

export const feed = (
  documents: DocumentDict,
  locale: Locale = DEFAULT_LOCALE,
) => {
  const now = Temporal.Now.zonedDateTimeISO("UTC");
  const channelLink = locale === DEFAULT_LOCALE
    ? `${BASE_URL}/`
    : `${BASE_URL}/${locale}/`;

  const selfLink = `${BASE_URL}${feedHrefOf(locale)}`;
  const rssLang = locale === "ko" ? "ko-kr" : "en-us";

  const items = Object.values(documents)
    .filter((doc) => isArticle(doc) && localeOf(doc.filename) === locale)
    .sort((a, b) => {
      const aTime = a.createdAt?.epochMilliseconds ?? 0;
      const bTime = b.createdAt?.epochMilliseconds ?? 0;
      return bTime - aTime;
    })
    .map((doc) => {
      const link = urlOf(doc.filename);

      const pubDate = toRFC822(
        doc.createdAt?.toZonedDateTimeISO("UTC") ?? now,
      );

      return `<item>
<title>${escapeXml(title(doc))}</title>
<link>${escapeXml(link)}</link>
<guid>${escapeXml(link)}</guid>
<description>${escapeXml(description(doc))}</description>
<pubDate>${pubDate}</pubDate>
</item>`;
    });

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${escapeXml(SITE_TITLE[locale])}</title>
<link>${escapeXml(channelLink)}</link>
<atom:link href="${
    escapeXml(selfLink)
  }" rel="self" type="application/rss+xml" />
<description>${escapeXml(SITE_DESCRIPTION[locale])}</description>
<language>${rssLang}</language>
<lastBuildDate>${toRFC822(now)}</lastBuildDate>
${items.join("\n")}
</channel>
</rss>`;
};

const plainDate = (document: Document) => {
  return document.createdAt
    ?.toZonedDateTimeISO("Asia/Seoul")
    .toPlainDate()
    .toString();
};

const truncateDescription = (text: string, maxLength: number): string => {
  if (text.length <= maxLength) return text;

  const sliced = text.slice(0, maxLength);
  const sentenceEnd = Math.max(
    sliced.lastIndexOf(". "),
    sliced.lastIndexOf("? "),
    sliced.lastIndexOf("! "),
  );

  if (sentenceEnd >= Math.floor(maxLength * 0.55)) {
    return sliced.slice(0, sentenceEnd + 1).trim();
  }

  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace >= Math.floor(maxLength * 0.6)) {
    return `${sliced.slice(0, lastSpace).trim()}...`;
  }

  return `${sliced.trim()}...`;
};

const stripHtmlToText = (html: string): string =>
  decodeHtmlEntities(
    html
      .replace(/<\/(?:p|div|li|blockquote|h[1-6]|tr|dt|dd)>|<br\s*\/?>/gi, " ")
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  );

const decodeHtmlEntities = (str: string): string =>
  str
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) =>
      String.fromCodePoint(parseInt(dec, 10)))
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&");

const serializeJsonLd = (value: unknown): string =>
  JSON.stringify(value).replaceAll("</", "<\\/");

const toRFC822 = (zdt: Temporal.ZonedDateTime): string => {
  const utc = zdt.withTimeZone("UTC");
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];

  const pad = (n: number) => String(n).padStart(2, "0");

  return `${days[utc.dayOfWeek - 1]}, ${pad(utc.day)} ${
    months[utc.month - 1]
  } ${utc.year} ${pad(utc.hour)}:${pad(utc.minute)}:${pad(utc.second)} GMT`;
};

const escapeXml = (str: string): string =>
  str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

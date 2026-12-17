import { DocumentDict } from "@simpesys/core";
import { BASE_URL } from "./consts.ts";
import { description, mapTemplate, Template } from "./template.ts";
import {
  alternatesOf,
  DEFAULT_LOCALE,
  feedHrefOf,
  type Locale,
  localeOf,
  urlOf,
} from "./i18n.ts";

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
            escape(alt.hreflang)
          }" href="${escape(alt.href)}" />`,
      )
      .join("");

    return `<url><loc>${escape(loc)}</loc>${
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
  const channelTitle = locale === "ko" ? "박성범 Simon Park" : "Simon Park";

  const items = Object.values(documents)
    .filter((doc) =>
      mapTemplate(doc) === Template.Article &&
      localeOf(doc.filename) === locale
    )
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
<title>${escape(doc.title)}</title>
<link>${escape(link)}</link>
<guid>${escape(link)}</guid>
<description>${escape(description(doc))}</description>
<pubDate>${pubDate}</pubDate>
</item>`;
    });

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${escape(channelTitle)}</title>
<link>${escape(channelLink)}</link>
<atom:link href="${escape(selfLink)}" rel="self" type="application/rss+xml" />
<description>Recently published articles</description>
<language>${rssLang}</language>
<lastBuildDate>${toRFC822(now)}</lastBuildDate>
${items.join("\n")}
</channel>
</rss>`;
};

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

const escape = (str: string): string =>
  str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

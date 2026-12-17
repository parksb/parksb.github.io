import {
  type Cache,
  type Document,
  type DocumentDict,
  Simpesys,
} from "@simpesys/core";
import mdLazyImage from "markdown-it-image-lazy-loading";
import type { RenderRule } from "markdown-it/renderer";
import * as sass from "sass";
import { feed, sitemap } from "./utils/metadata.ts";
import { feedHrefOf, LOCALES, pathOf } from "./utils/i18n.ts";
import { mapTemplate, render, Template } from "./utils/template.ts";
import { logger } from "./utils/logger.ts";
import { minifyHtml } from "./utils/minify.ts";

const dirname = new URL(".", import.meta.url).pathname;

logger.info("init system...");
const initStartTime = performance.now();

const cachePath = ".simpesys.cache.json";
let cache: Cache | undefined;

try {
  const content = await Deno.readTextFile(cachePath);
  cache = JSON.parse(content);
} catch { /* do notihing */ }

const simpesys = await new Simpesys({
  docs: {
    backlinksSectionTitle: null,
    subdocumentsSectionTitle: ["ARTICLES", "PROJECTS", "HIDDEN"],
    toc: {
      levels: [3, 4],
      marker: {
        default: null,
        pattern: /^::: TOC :::$/im,
      },
    },
  },
  hooks: {
    manipulateMarkdown: (markdown) => {
      return markdown.replace(
        /^# (.+?)\s*--\s*(.+)$/gm,
        (_, title, subtitle) => `# ${title.trim()} <span>-- ${subtitle}</span>`,
      );
    },
    configureMarkdownConverter: (md) => {
      const renderFootnoteOpen = md.renderer.rules.footnote_open!;
      const renderFootnoteAnchorName = md.renderer.rules.footnote_anchor_name!;

      const renderLinkedFootnote: RenderRule = (
        tokens,
        idx,
        options,
        env,
        renderer,
      ) => {
        const number = tokens[idx].meta.id + 1;
        const id = renderFootnoteAnchorName(
          tokens,
          idx,
          options,
          env,
          renderer,
        );

        return renderFootnoteOpen(tokens, idx, options, env, renderer) +
          `<a href="#fnref${
            md.utils.escapeHtml(id)
          }" class="footnote-backref">[${number}]</a>`;
      };

      md.renderer.rules.footnote_anchor = () => "";
      md.renderer.rules.footnote_open = renderLinkedFootnote;

      md.use(mdLazyImage, {
        decoding: true,
        image_size: true,
        base_path: `${dirname}/../`,
        exclude_extensions: [".mp4"],
        skip_count: 1,
        max_width: 800,
      });
    },
    renderInternalLink: (key: string, label?: string) =>
      `<a href="${pathOf(key)}">${label ?? key}</a>`,
  },
}).init({ syncMetadata: true, cache: { version: "v2", previous: cache } });

try {
  const content = JSON.stringify(simpesys.getCache());
  await Deno.writeTextFile(cachePath, content);
} catch (error) {
  logger.warn(`failed to write cache file: ${error}`);
}

logger.success(
  `loaded ${Object.keys(simpesys.getDocuments()).length} documents in ${
    (
      performance.now() - initStartTime
    ).toFixed(2)
  }ms`,
);

const stylesCache = new Map<Template, string>();
const compileStyles = (template: Template): string => {
  let styles = stylesCache.get(template);

  if (styles === undefined) {
    const css = sass.compile(`${dirname}/styles/${template}.scss`).css;
    styles = minifyHtml(`<style>${css}</style>`);
    stylesCache.set(template, styles);
  }

  return styles;
};

const renderTemplate = async (document: Document, template: Template) => {
  const styleTag = compileStyles(template);
  const content = await render(document, template, styleTag);

  await Deno.writeTextFile(
    `${dirname}/../build/${document.filename}.html`,
    content,
  );
};

const buildSitemap = async (documents: DocumentDict) => {
  // if (Deno.env.get("ENV") !== "production") return;
  const content = sitemap(documents);
  await Deno.writeTextFile(`${dirname}/../build/sitemap.xml`, content);
};

const buildFeed = async (documents: DocumentDict) => {
  // if (Deno.env.get("ENV") !== "production") return;
  await Promise.all(
    LOCALES.map(async (locale) => {
      const content = feed(documents, locale);
      await Deno.writeTextFile(
        `${dirname}/../build${feedHrefOf(locale)}`,
        content,
      );
    }),
  );
};

const copyImages = async () => {
  await Deno.mkdir(`${dirname}/../build/images`, { recursive: true });
  for await (const entry of Deno.readDir(`${dirname}/../images`)) {
    if (entry.isFile) {
      await Deno.copyFile(
        `${dirname}/../images/${entry.name}`,
        `${dirname}/../build/images/${entry.name}`,
      );
    }
  }
};

const copyStaticFiles = async (
  srcDir = `${dirname}/../static`,
  destDir = `${dirname}/../build`,
) => {
  await Deno.mkdir(destDir, { recursive: true });
  for await (const entry of Deno.readDir(srcDir)) {
    const srcPath = `${srcDir}/${entry.name}`;
    const destPath = `${destDir}/${entry.name}`;

    if (entry.isFile) {
      await Deno.copyFile(srcPath, destPath);
    } else if (entry.isDirectory) {
      await copyStaticFiles(srcPath, destPath);
    }
  }
};

const main = async () => {
  const documents = simpesys.getDocuments();

  await Promise.all(
    ["", "article", "work", "en/article", "en/work"].map((directory) =>
      Deno.mkdir(`${dirname}/../build/${directory}`, { recursive: true })
    ),
  );

  await Promise.all([
    copyStaticFiles(),
    buildSitemap(documents),
    buildFeed(documents),
    copyImages(),
    ...(Object.values(documents) as Document[]).map((document) =>
      renderTemplate(document, mapTemplate(document)).then(() =>
        logger.info(
          `rendered ${document.filename}.md for ${
            document.title.replace(/<.*>/g, "")
          }`,
        )
      )
    ),
  ]);
};

logger.info("building...");
const buildStartTime = performance.now();
await main();
logger.success(
  `build completed in ${(performance.now() - buildStartTime).toFixed(2)}ms`,
);

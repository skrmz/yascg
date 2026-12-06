import { marked, type Token } from "marked";
import type { SpellComponents } from "@/domain/spells";

export interface MarkdownInline {
  type: "text" | "strong" | "em" | "code";
  value: string;
}

/** Link, emitted only when anchor rendering is explicitly enabled. */
export interface LinkInline {
  type: "link";
  href: string;
  value: string;
  /** Set when the Markdown link title is `download`, requesting a file download. */
  download?: true | string;
}

/** Structured indicator for a component description; `value` is the localized letter. */
export interface ComponentInline {
  type: "component";
  component: "verbal" | "somatic";
  value: string;
}

export type InlineNode = MarkdownInline | LinkInline | ComponentInline;

export interface ParseMarkdownOptions {
  /** `"text"` renders links as plain text; `"anchor"` allows safe external links. */
  links?: "text" | "anchor";
  /** Maps download links to trusted, caller-supplied URLs. */
  downloadLinks?: ReadonlyMap<string, string>;
}

const SAFE_LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);
const SAME_ORIGIN_BASE = "https://same-origin.invalid";

function safeHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const href = value.trim();
  if (href === "") return null;
  if (href.startsWith("/")) {
    try {
      const url = new URL(href, SAME_ORIGIN_BASE);
      return url.origin === SAME_ORIGIN_BASE ? href : null;
    } catch {
      return null;
    }
  }
  try {
    const url = new URL(href);
    return SAFE_LINK_PROTOCOLS.has(url.protocol) ? href : null;
  } catch {
    return null;
  }
}

export type TextInline = Extract<InlineNode, { type: "text" } | { type: "code" }>;
export type ContainerInline = Extract<InlineNode, { type: "strong" } | { type: "em" }>;

export type BlockSection = "higherLevels";

export interface ListBlock {
  type: "list";
  ordered: boolean;
  /** First visible marker number for ordered lists. */
  start?: number;
  items: InlineNode[][];
  /** Nested lists aligned by item index. */
  sublists?: ListBlock[][];
  section?: BlockSection;
  role?: "notes";
}

export interface BlockQuoteBlock {
  type: "blockquote";
  children: BlockNode[];
  section?: BlockSection;
}

export interface TableBlock {
  type: "table";
  header: InlineNode[][];
  rows: InlineNode[][][];
  section?: BlockSection;
}

export interface HeadingBlock {
  type: "heading";
  depth: number;
  children: InlineNode[];
  section?: BlockSection;
}

export interface ParagraphBlock {
  type: "paragraph";
  children: InlineNode[];
  section?: BlockSection;
  /** Set on the first component-description paragraph to render a leading rule. */
  firstComponentDescription?: boolean;
}

export interface CodeBlock {
  type: "code";
  value: string;
  section?: BlockSection;
}

export interface RuleBlock {
  type: "hr";
  section?: BlockSection;
}

export type BlockNode =
  | HeadingBlock
  | ParagraphBlock
  | ListBlock
  | TableBlock
  | CodeBlock
  | BlockQuoteBlock
  | RuleBlock;

function tokenChildren(token: Token): Token[] {
  const value = (token as { tokens?: Token[] }).tokens;
  return Array.isArray(value) ? value : [];
}

function plainText(token: Token): string {
  const raw = (token as { text?: string; raw?: string }).text;
  if (typeof raw === "string") return raw;
  const tokens = tokenChildren(token);
  if (tokens.length > 0) return tokens.map(plainText).join("");
  const fallback = (token as { raw?: string }).raw;
  return typeof fallback === "string" ? fallback : "";
}

/** Converts inline markdown tokens into a safe, allowlisted inline AST. */
export function parseInline(
  tokens: readonly Token[] | undefined,
  options: ParseMarkdownOptions = {},
): InlineNode[] {
  if (!tokens) return [];
  const nodes: InlineNode[] = [];
  for (const token of tokens) {
    switch (token.type) {
      case "strong":
        nodes.push(...wrapInlines("strong", parseInline(tokenChildren(token), options)));
        break;
      case "em":
        nodes.push(...wrapInlines("em", parseInline(tokenChildren(token), options)));
        break;
      case "codespan":
        nodes.push({ type: "code", value: plainText(token) });
        break;
      case "link": {
        const { href: destination, title } = token as { href: string; title?: string };
        const isDownload = title?.toLowerCase() === "download";
        const bundledHref = isDownload ? options.downloadLinks?.get(destination) : undefined;
        const href = options.links === "anchor" ? (bundledHref ?? safeHref(destination)) : null;
        if (href) {
          nodes.push({
            type: "link",
            href,
            value: plainText(token),
            ...(isDownload ? { download: bundledHref ? destination : true } : {}),
          });
        } else {
          nodes.push(...parseInline(tokenChildren(token), options));
        }
        break;
      }
      case "del":
        nodes.push(...parseInline(tokenChildren(token), options));
        break;
      case "image":
        nodes.push({ type: "text", value: plainText(token) });
        break;
      case "br":
        nodes.push({ type: "text", value: "\n" });
        break;
      case "html": {
        // Raw HTML is disabled except the harmless `<br>` line-break tag.
        const raw = (token as { raw?: unknown }).raw;
        if (typeof raw === "string" && /^<br\s*\/?>$/i.test(raw.trim())) {
          nodes.push({ type: "text", value: "\n" });
        }
        break;
      }
      case "escape":
      case "text":
      case "url":
      case "autolink":
        nodes.push(...inlineFromTextToken(token, options));
        break;
      default:
        if (tokenChildren(token).length > 0) {
          nodes.push(...parseInline(tokenChildren(token), options));
        } else {
          nodes.push({ type: "text", value: plainText(token) });
        }
    }
  }
  return nodes;
}

function inlineFromTextToken(token: Token, options: ParseMarkdownOptions): InlineNode[] {
  const children = tokenChildren(token);
  if (children.length > 0) return parseInline(children, options);
  return [{ type: "text", value: plainText(token) }];
}

function wrapInlines(kind: "strong" | "em", nodes: readonly InlineNode[]): InlineNode[] {
  return nodes.map((node) => ({ type: kind, value: node.value }));
}

function parseBlocks(tokens: readonly Token[], options: ParseMarkdownOptions): BlockNode[] {
  const blocks: BlockNode[] = [];
  for (const token of tokens) {
    switch (token.type) {
      case "space":
        break;
      case "heading":
        blocks.push({
          type: "heading",
          depth: (token as { depth?: number }).depth ?? 1,
          children: parseInline(tokenChildren(token), options),
        });
        break;
      case "paragraph":
        blocks.push({ type: "paragraph", children: parseInline(tokenChildren(token), options) });
        break;
      case "text":
        blocks.push({ type: "paragraph", children: parseInline(tokenChildren(token), options) });
        break;
      case "code":
        blocks.push({ type: "code", value: (token as { text?: string }).text ?? "" });
        break;
      case "hr":
        blocks.push({ type: "hr" });
        break;
      case "blockquote":
        blocks.push({ type: "blockquote", children: parseBlocks(tokenChildren(token), options) });
        break;
      case "list":
        blocks.push(parseList(token, options));
        break;
      case "table":
        blocks.push(parseTable(token, options));
        break;
      default:
        if (tokenChildren(token).length > 0) {
          blocks.push(...parseBlocks(tokenChildren(token), options));
        }
        break;
    }
  }
  return blocks;
}

function parseList(token: Token, options: ParseMarkdownOptions): ListBlock {
  const listToken = token as { ordered?: boolean; start?: number; items?: Token[] };
  const items = Array.isArray(listToken.items) ? listToken.items : [];
  const parsed: InlineNode[][] = [];
  const sublists: ListBlock[][] = [];
  let hasSublists = false;
  for (const item of items) {
    const itemTokens = tokenChildren(item);
    const inline: InlineNode[] = [];
    const itemSublists: ListBlock[] = [];
    for (const inner of itemTokens) {
      if (inner.type === "list") {
        itemSublists.push(parseList(inner, options));
        continue;
      }
      if (inner.type === "paragraph" || inner.type === "text") {
        inline.push(...parseInline(tokenChildren(inner), options));
      } else if (inner.type === "code") {
        inline.push({ type: "code", value: (inner as { text?: string }).text ?? "" });
      }
    }
    if (inline.length === 0 && itemSublists.length === 0) {
      inline.push({ type: "text", value: plainText(item) });
    }
    if (itemSublists.length > 0) hasSublists = true;
    parsed.push(inline);
    sublists.push(itemSublists);
  }
  return {
    type: "list",
    ordered: Boolean(listToken.ordered),
    ...(typeof listToken.start === "number" ? { start: listToken.start } : {}),
    items: parsed,
    ...(hasSublists ? { sublists } : {}),
  };
}

function parseTable(token: Token, options: ParseMarkdownOptions): TableBlock {
  const tableToken = token as {
    header?: Array<{ tokens?: Token[] }>;
    rows?: Array<Array<{ tokens?: Token[] }>>;
  };
  const header = (tableToken.header ?? []).map((cell) => parseInline(cell.tokens, options));
  const rows = (tableToken.rows ?? []).map((row) =>
    row.map((cell) => parseInline(cell.tokens, options)),
  );
  return { type: "table", header, rows };
}

/** Parses untrusted Markdown into a safe AST. Raw HTML is dropped and links are text by default. */
export function parseMarkdown(markdown: string, options: ParseMarkdownOptions = {}): BlockNode[] {
  if (markdown.trim() === "") return [];
  const tokens = marked.lexer(markdown, { gfm: true });
  return parseBlocks(tokens, options);
}

export const HIGHER_LEVELS_HEADING: HeadingBlock = {
  type: "heading",
  depth: 3,
  children: [{ type: "text", value: "Higher Levels" }],
};

export interface ComponentMarkers {
  verbal: string;
  somatic: string;
}

/**
 * Builds component-description blocks (verbal then somatic) for a spell. A block
 * is emitted only when the matching component boolean is enabled and the trimmed
 * description is non-empty. Built directly (not via `marked`) so author text is
 * never re-interpreted as Markdown.
 */
export function componentDescriptionBlocks(
  spell: { components?: SpellComponents },
  markers: ComponentMarkers,
): ParagraphBlock[] {
  const blocks: ParagraphBlock[] = [];
  const components = spell.components;
  if (!components) return blocks;
  const verbal = components.verbalDescription?.trim();
  if (components.verbal && verbal) {
    blocks.push({
      type: "paragraph",
      children: [
        { type: "component", component: "verbal", value: markers.verbal },
        { type: "text", value: ` ${verbal}` },
      ],
    });
  }
  const somatic = components.somaticDescription?.trim();
  if (components.somatic && somatic) {
    blocks.push({
      type: "paragraph",
      children: [
        { type: "component", component: "somatic", value: markers.somatic },
        { type: "text", value: ` ${somatic}` },
      ],
    });
  }
  const [first] = blocks;
  if (first) first.firstComponentDescription = true;
  return blocks;
}

export interface ParseSpellBodyOptions {
  markSections?: boolean;
}

export function parseSpellBody(
  spell: {
    description: readonly string[];
    higherLevels?: readonly string[];
    components?: SpellComponents;
  },
  higherLevelsHeading: string,
  markers: ComponentMarkers,
  options: ParseSpellBodyOptions = {},
): BlockNode[] {
  const blocks: BlockNode[] = [];
  blocks.push(...parseMarkdown(spell.description.join("\n\n")));
  if (spell.higherLevels && spell.higherLevels.length > 0) {
    const higher = spell.higherLevels.filter((part) => part.trim() !== "");
    if (higher.length > 0) {
      const higherBlocks: BlockNode[] = [
        {
          type: "heading",
          depth: HIGHER_LEVELS_HEADING.depth,
          children: [{ type: "text", value: higherLevelsHeading }],
        },
        ...parseMarkdown(higher.join("\n\n")),
      ];
      if (options.markSections) {
        for (const block of higherBlocks) block.section = "higherLevels";
      }
      blocks.push(...higherBlocks);
    }
  }
  blocks.push(...componentDescriptionBlocks(spell, markers));
  return blocks;
}

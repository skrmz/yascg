import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { componentLabelKey } from "@/locales/labels.ts";
import type { BlockNode, InlineNode, ListBlock } from "./parse.ts";

function ComponentMarker({
  component,
  letter,
}: {
  component: "verbal" | "somatic";
  letter: string;
}) {
  const { t } = useTranslation();
  const label = t(componentLabelKey(component));
  return (
    <span
      className="component-marker"
      role="img"
      aria-label={label}
      title={label}
      data-component={component}
    >
      <span className="component-marker-glyph" aria-hidden="true">
        {letter}
      </span>
    </span>
  );
}

/** Renders authored newlines as explicit breaks; HTML collapses raw "\n" in text. */
function renderText(value: string, keyPrefix: string): ReactNode[] {
  return value
    .split(/\r?\n/)
    .flatMap((line, index) =>
      index === 0 ? [line] : [<br key={`${keyPrefix}-br-${index}`} />, line],
    );
}

function renderInline(nodes: readonly InlineNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case "text":
        return <Fragment key={key}>{renderText(node.value, key)}</Fragment>;
      case "strong":
        return <strong key={key}>{renderText(node.value, key)}</strong>;
      case "em":
        return <em key={key}>{renderText(node.value, key)}</em>;
      case "code":
        return <code key={key}>{node.value}</code>;
      case "link":
        return (
          <a
            key={key}
            href={node.href}
            target={node.download ? undefined : "_blank"}
            rel="noopener noreferrer"
            download={node.download === true ? "" : node.download}
            className="text-primary underline underline-offset-2 hover:text-primary/80"
          >
            {node.value}
          </a>
        );
      case "component":
        return <ComponentMarker key={key} component={node.component} letter={node.value} />;
      default:
        return null;
    }
  });
}

export function Inline({ nodes }: { nodes: readonly InlineNode[] }) {
  return <>{renderInline(nodes, "i")}</>;
}

function renderList(
  block: ListBlock,
  keyPrefix: string,
  renderCode?: (value: string, key: string) => ReactNode,
): ReactNode {
  const items = block.items.map((item, index) => {
    const nested = block.sublists?.[index] ?? [];
    return (
      <li key={`${keyPrefix}-li-${index}`}>
        {renderInline(item, `${keyPrefix}-li-${index}`)}
        {nested.map((child, childIndex) => (
          <Block
            key={`${keyPrefix}-nested-${index}-${childIndex}`}
            block={child}
            keyPrefix={`${keyPrefix}-nested-${index}-${childIndex}`}
            renderCode={renderCode}
          />
        ))}
      </li>
    );
  });

  return block.ordered ? (
    <ol className="card-ol" start={block.start}>
      {items}
    </ol>
  ) : (
    <ul className="card-ul">{items}</ul>
  );
}

export function Block({
  block,
  keyPrefix,
  renderCode,
}: {
  block: BlockNode;
  keyPrefix: string;
  renderCode?: (value: string, key: string) => ReactNode;
}) {
  switch (block.type) {
    case "heading": {
      const content = renderInline(block.children, `${keyPrefix}-h`);
      const depthClass = `card-h-level-${Math.min(block.depth, 3)}`;
      if (block.depth <= 2) {
        return <h3 className={`card-h ${depthClass}`}>{content}</h3>;
      }
      return <div className={`card-h card-h-sub ${depthClass}`}>{content}</div>;
    }
    case "paragraph": {
      const paragraph = <p className="card-p">{renderInline(block.children, `${keyPrefix}-p`)}</p>;
      return block.firstComponentDescription ? (
        <div className="component-marker-container">{paragraph}</div>
      ) : (
        paragraph
      );
    }
    case "list":
      return renderList(block, keyPrefix, renderCode);
    case "blockquote":
      return (
        <blockquote className="card-blockquote">
          {block.children.map((child, index) => (
            <Block
              key={`${keyPrefix}-quote-${index}`}
              block={child}
              keyPrefix={`${keyPrefix}-quote-${index}`}
              renderCode={renderCode}
            />
          ))}
        </blockquote>
      );
    case "table":
      return (
        <table className="card-table">
          <thead>
            <tr>
              {block.header.map((cell, index) => (
                <th key={`${keyPrefix}-th-${index}`}>
                  {renderInline(cell, `${keyPrefix}-th-${index}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, rowIndex) => (
              <tr key={`${keyPrefix}-tr-${rowIndex}`}>
                {row.map((cell, cellIndex) => (
                  <td key={`${keyPrefix}-td-${rowIndex}-${cellIndex}`}>
                    {renderInline(cell, `${keyPrefix}-td-${rowIndex}-${cellIndex}`)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "code":
      return renderCode ? (
        renderCode(block.value, `${keyPrefix}-code`)
      ) : (
        <pre className="card-pre">{block.value}</pre>
      );
    case "hr":
      return <hr className="card-hr" />;
    default:
      return null;
  }
}

export function BlockList({
  blocks,
  renderCode,
}: {
  blocks: readonly BlockNode[];
  renderCode?: (value: string, key: string) => ReactNode;
}) {
  return (
    <>
      {blocks.map((block, index) => (
        <Block key={`b-${index}`} block={block} keyPrefix={`b-${index}`} renderCode={renderCode} />
      ))}
    </>
  );
}

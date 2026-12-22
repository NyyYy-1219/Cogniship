import { useMemo, type ReactNode } from 'react';
import { loadBlogMedia } from '../lib/localStore';

interface MarkdownProps {
  source: string;
  className?: string;
}

/** 仅允许 http(s) / mailto / 站内路径 / 锚点 / 栅格图片 dataURL，避免 javascript:、SVG 脚本等 */
function safeHref(raw: string): string | null {
  const url = raw.trim();
  if (!url) return null;
  if (/^(https?:|mailto:)/i.test(url) || url.startsWith('/') || url.startsWith('#')) return url;
  if (/^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(url)) return url;
  return null;
}

/** 图片地址：站内 blog.media 自定义引用，或普通安全 URL */
function resolveImageSrc(raw: string, media: Record<string, string>): string | null {
  const url = raw.trim();
  if (url.startsWith('blog-media:')) {
    const id = url.slice('blog-media:'.length);
    return id ? (media[id] ?? null) : null;
  }
  return safeHref(url);
}

/** 行内语法：`code`、**粗**、__粗__、~~删~~、==高亮==、![图](url|blog-media:id)、[链接](url)、*斜*、_斜_、换行 */
function renderInline(
  text: string,
  keyPrefix: string,
  media: Record<string, string>,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern =
    /(`[^`\n]+`)|(\*\*[^\n]+?\*\*)|(__[^\n]+?__)|(~~[^\n]+?~~)|(!\[[^\]\n]*\]\([^)\n]+\))|(\[[^\]\n]+\]\([^)\n]+\))|(\*[^*\n]+\*)|(_[^_\n]+_)|(==[^\n]+?==)|(\n)/g;
  let lastIndex = 0;
  let index = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const key = `${keyPrefix}-i${index++}`;
    const token = match[0];

    if (match[1]) {
      nodes.push(
        <code key={key} className="shz-md__code">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (match[2] || match[3]) {
      nodes.push(<strong key={key}>{renderInline(token.slice(2, -2), key, media)}</strong>);
    } else if (match[4]) {
      nodes.push(<del key={key}>{renderInline(token.slice(2, -2), key, media)}</del>);
    } else if (match[5]) {
      const image = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(token);
      const src = image ? resolveImageSrc(image[2], media) : null;
      if (image && src) {
        nodes.push(
          <img key={key} className="shz-md__img" src={src} alt={image[1]} loading="lazy" />,
        );
      } else {
        nodes.push(token);
      }
    } else if (match[6]) {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      const href = link ? safeHref(link[2]) : null;
      if (link && href) {
        const external = /^https?:/i.test(href);
        nodes.push(
          <a
            key={key}
            href={href}
            onClick={(event) => event.stopPropagation()}
            {...(external ? { target: '_blank', rel: 'noreferrer noopener' } : {})}
          >
            {renderInline(link[1], key, media)}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else if (match[7] || match[8]) {
      nodes.push(<em key={key}>{renderInline(token.slice(1, -1), key, media)}</em>);
    } else if (match[9]) {
      nodes.push(
        <mark key={key} className="shz-md__mark">
          {renderInline(token.slice(2, -2), key, media)}
        </mark>,
      );
    } else if (match[10]) {
      nodes.push(<br key={key} />);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

type Block =
  | { type: 'paragraph'; text: string }
  | { type: 'heading'; level: number; text: string }
  | { type: 'code'; code: string }
  | { type: 'quote'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'hr' };

function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  const listItem = /^\s*[-*+]\s+/;
  const orderedItem = /^\s*\d+[.)]\s+/;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (/^\s*$/.test(line)) {
      i += 1;
      continue;
    }

    if (line.trim().startsWith('```')) {
      const buf: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        buf.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', code: buf.join('\n') });
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] });
      i += 1;
      continue;
    }

    if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'quote', text: buf.join('\n') });
      continue;
    }

    if (listItem.test(line)) {
      const items: string[] = [];
      while (i < lines.length && listItem.test(lines[i])) {
        items.push(lines[i].replace(listItem, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (orderedItem.test(line)) {
      const items: string[] = [];
      while (i < lines.length && orderedItem.test(lines[i])) {
        items.push(lines[i].replace(orderedItem, ''));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    const paragraph: string[] = [];
    while (i < lines.length) {
      const current = lines[i];
      if (
        /^\s*$/.test(current) ||
        current.trim().startsWith('```') ||
        /^(#{1,6})\s+/.test(current) ||
        /^\s*>\s?/.test(current) ||
        listItem.test(current) ||
        orderedItem.test(current) ||
        /^\s*(?:---|\*\*\*|___)\s*$/.test(current)
      ) {
        break;
      }
      paragraph.push(current);
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
  }

  return blocks;
}

export default function Markdown({ source, className = '' }: MarkdownProps) {
  const blocks = useMemo(() => parseBlocks(source), [source]);
  const media = loadBlogMedia();

  return (
    <div className={`shz-md${className ? ` ${className}` : ''}`}>
      {blocks.map((block, index) => {
        const key = `b-${index}`;

        switch (block.type) {
          case 'heading': {
            const Heading = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
            return (
              <Heading key={key} className={`shz-md__h shz-md__h${block.level}`}>
                {renderInline(block.text, key, media)}
              </Heading>
            );
          }
          case 'code':
            return (
              <pre key={key} className="shz-md__pre">
                <code>{block.code}</code>
              </pre>
            );
          case 'quote':
            return (
              <blockquote key={key} className="shz-md__quote">
                {renderInline(block.text, key, media)}
              </blockquote>
            );
          case 'ul':
            return (
              <ul key={key} className="shz-md__ul">
                {block.items.map((item, i) => (
                  <li key={`${key}-${i}`}>{renderInline(item, `${key}-${i}`, media)}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={key} className="shz-md__ol">
                {block.items.map((item, i) => (
                  <li key={`${key}-${i}`}>{renderInline(item, `${key}-${i}`, media)}</li>
                ))}
              </ol>
            );
          case 'hr':
            return <hr key={key} className="shz-md__hr" />;
          default:
            return (
              <p key={key} className="shz-md__p">
                {renderInline(block.text, key, media)}
              </p>
            );
        }
      })}
    </div>
  );
}

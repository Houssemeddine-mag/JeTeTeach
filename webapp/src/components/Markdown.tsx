import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useMemo } from 'react';

export function Markdown({ text, className = '' }: { text: string; className?: string }) {
  const html = useMemo(() => {
    try {
      return DOMPurify.sanitize(marked.parse(text || '', { async: false }) as string, {
        ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'b', 'i', 'u', 'code', 'pre', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'span', 'div', 'a'],
        ALLOWED_ATTR: ['href', 'title', 'class'],
      });
    } catch {
      return '';
    }
  }, [text]);
  return <div className={`markdown ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

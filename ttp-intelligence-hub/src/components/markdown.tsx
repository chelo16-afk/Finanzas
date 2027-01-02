import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Sin HTML ni imágenes: el texto de un modelo no es de confianza. */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown break-words text-sm leading-relaxed">
      <ReactMarkdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]}
        components={{ a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" /> }}>
        {text}
      </ReactMarkdown>
    </div>
  );
});

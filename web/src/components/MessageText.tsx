import React from "react";
function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={i} className="font-semibold text-[var(--ink)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] text-[var(--ink)] text-xs font-mono"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export function FormattedMessage({ content, isUser }: { content: string; isUser: boolean }) {
  if (isUser) {
    return <span className="whitespace-pre-wrap">{content}</span>;
  }

  if (content.includes("|") && /\|\s*:?-{3}/.test(content)) {
    const lines=content.split("\n");
    const start=lines.findIndex(l=>/\|\s*:?-{3}/.test(l))-1;
    if (start>=0) {
      const rows=lines.slice(start).filter(l=>l.includes("|")&&!/\|\s*:?-{3}/.test(l));
      return <div className="overflow-x-auto"><p>{lines.slice(0,start).join(" ")}</p><table className="w-full text-left"><tbody>{rows.map((line,i)=><tr key={i}>{line.replace(/^\||\|$/g,"").split("|").map((cell,j)=><td key={j} className="border-b border-[var(--line)] p-2">{renderInlineFormatting(cell.trim())}</td>)}</tr>)}</tbody></table>{lines.slice(start+2).filter(l=>!l.includes("|")).join(" ")}</div>
    }
  }
  const blocks = content.split(/```[\s\S]*?```/g);
  const codeMatches = content.match(/```[\s\S]*?```/g) ?? [];

  return (
    <div className="space-y-2">
      {blocks.map((block, bIdx) => {
        const lines = block.split("\n").filter((l, idx, arr) => !(l === "" && (idx === 0 || idx === arr.length - 1)));
        return (
          <React.Fragment key={bIdx}>
            {lines.length > 0 && (
              <div className="space-y-1">
                {lines.map((line, lIdx) => {
                  const trimmed = line.trim();
                  if (trimmed.startsWith("- ")) {
                    return (
                      <div key={lIdx} className="flex items-start gap-2 pl-1">
                        <span className="text-[var(--accent)] mt-0.5" aria-hidden="true">
                          •
                        </span>
                        <span className="flex-1">{renderInlineFormatting(trimmed.slice(2))}</span>
                      </div>
                    );
                  }
                  if (!trimmed) return <div key={lIdx} className="h-1" />;
                  return <p key={lIdx}>{renderInlineFormatting(line)}</p>;
                })}
              </div>
            )}
            {codeMatches[bIdx] && (
              <pre className="p-3 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-xs font-mono overflow-x-auto text-[var(--ink)]">
                {codeMatches[bIdx].replace(/^```\w*\n?/, "").replace(/\n?```$/, "")}
              </pre>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

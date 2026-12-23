import { externalLabel, externalLinks, isWebLink } from "../domain/schema";

/**
 * A ticket's external links, each labelled by its key (CUST-9001), opening in a new
 * tab. Several when several external tickets are the same issue; the first is the
 * ticket's own. A click opens the link only, never the editor or a drag.
 */
export default function ExternalLinks({ url, chip = false, empty = null }: {
  url: string | null;
  /** As small chips, for cards and rows. */
  chip?: boolean;
  /** Shown when there is no link. */
  empty?: React.ReactNode;
}) {
  const links = externalLinks(url);
  if (links.length === 0) return <>{empty}</>;
  return (
    <span className="ext-links">
      {links.map((href) => !isWebLink(href) ? <span key={href} title={href}>{href}</span> : (
        <a key={href} className={chip ? "chip mini ext" : "ext"} href={href} target="_blank" rel="noreferrer"
           draggable={false} title={href} onClick={(e) => e.stopPropagation()}>
          {externalLabel(href)}{chip ? " ↗" : ""}
        </a>
      ))}
    </span>
  );
}

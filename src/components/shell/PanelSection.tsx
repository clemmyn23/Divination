import type { ComponentType } from "react";

import type { SectionModel } from "../../core/pipeline/model.ts";
import type { PanelKind } from "../../sources/models.ts";
import { PANELS } from "../panels/registry.tsx";
import { PanelProvider } from "../parts/PanelContext.tsx";
import { ErrorBoundary } from "./ErrorBoundary.tsx";

/** The inside of a panel: the component for its kind, given its body. */
function PanelBody({ panel }: { panel: SectionModel["panel"] }) {
  if (panel.kind === "empty") {
    return <p className="empty">No data yet</p>;
  }
  if (panel.kind === "blank") {
    return null; // its error, above, says why there is nothing here
  }
  // The registry is typed kind by kind; a kind read from data has to be looked up by name.
  const Draw = PANELS[panel.kind as PanelKind] as ComponentType<{ body: unknown }> | undefined;
  if (Draw === undefined) {
    return <p className="source-error">could not draw this panel: nothing draws "{panel.kind}"</p>;
  }
  return <Draw body={panel.body} />;
}

/** One panel on the page: its heading, when its source was last read, its errors, its body. */
export function PanelSection({ section }: { section: SectionModel }) {
  const { panel } = section;
  return (
    <section
      id={panel.id}
      className={`panel tint-${panel.tint}`}
      data-source={section.sourceId}
      data-stale={String(section.stale)}
      data-size={panel.size === "short" ? "short" : "tall"}
    >
      <div className="panel-head">
        <h2>{panel.title}</h2>
        <p className="updated">
          {section.updated}
          {section.stale ? (
            <>
              {" "}
              <span className="dozing">dozing</span>
            </>
          ) : null}
        </p>
      </div>
      {section.errors.map((error) => (
        <p key={error} className="source-error">
          {error}
        </p>
      ))}
      <div className="panel-body">
        <PanelProvider id={panel.id}>
          <ErrorBoundary>
            <PanelBody panel={panel} />
          </ErrorBoundary>
        </PanelProvider>
      </div>
    </section>
  );
}

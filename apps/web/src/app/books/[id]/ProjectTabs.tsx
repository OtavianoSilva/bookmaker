"use client";

import { useState, type ReactNode } from "react";

type Props = {
  initialTab: "project" | "preview";
  project: ReactNode;
  preview: ReactNode;
};

export function BookProjectTabs({ initialTab, project, preview }: Props) {
  const [activeTab, setActiveTab] = useState(initialTab);

  return <>
    <nav className="project-tabs" role="tablist" aria-label="Seções do projeto">
      <button
        type="button"
        id="project-tab"
        role="tab"
        aria-selected={activeTab === "project"}
        aria-controls="project-tabpanel"
        className={activeTab === "project" ? "project-tab is-active" : "project-tab"}
        data-testid="project-tab"
        onClick={() => setActiveTab("project")}
      >
        Projeto
      </button>
      <button
        type="button"
        id="preview-tab"
        role="tab"
        aria-selected={activeTab === "preview"}
        aria-controls="preview-tabpanel"
        className={activeTab === "preview" ? "project-tab is-active" : "project-tab"}
        data-testid="preview-tab"
        onClick={() => setActiveTab("preview")}
      >
        Prévia
      </button>
    </nav>
    <section
      id="project-tabpanel"
      role="tabpanel"
      aria-labelledby="project-tab"
      hidden={activeTab !== "project"}
      data-testid="project-tabpanel"
    >
      {project}
    </section>
    <section
      id="preview-tabpanel"
      role="tabpanel"
      aria-labelledby="preview-tab"
      hidden={activeTab !== "preview"}
      data-testid="preview-tabpanel"
    >
      {preview}
    </section>
  </>;
}

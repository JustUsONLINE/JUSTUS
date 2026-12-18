import type { TemplateDefinition } from "./types";

export default function TemplateArtwork({ template, compact = false }: { template: TemplateDefinition; compact?: boolean }) {
  return (
    <div className={`template-art template-art--${template.id}${compact ? " template-art--compact" : ""}`}>
      <img src={template.background} alt="" loading="lazy" />
      <span className="template-art-caption">{template.caption}</span>
      <span className="template-art-mark">{template.mark}</span>
    </div>
  );
}

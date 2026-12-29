import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { FloralDecoration, Proposal } from "./types";
import { proposalFlowerOptions } from "./proposalFlowers";
import templateImage from "../Images/TEMPLATE-1.jpg";

type Props = {
  proposal: Proposal;
  preview: boolean;
  onFlowersChange?: (decorations: FloralDecoration[]) => void;
  children?: ReactNode;
};

function fillName(value: string, proposal: Proposal) {
  return value.replaceAll("{name}", proposal.recipientName || "you").replaceAll("{sender}", proposal.senderName || "");
}

export default function ProposalLetterExperience({ proposal, preview, onFlowersChange, children }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ id: string; pointerId: number; x: number; y: number } | null>(null);
  const [dragPosition, setDragPosition] = useState<{ id: string; x: number; y: number } | null>(null);
  const decorations = proposal.design?.floralDecorations || [];
  const photos = [...new Set([proposal.backgroundImage || proposal.coupleImage || "", ...(proposal.mediaUrls || [])].filter(Boolean))];
  const title = fillName(proposal.title || "A little note for you", proposal);
  const message = fillName(proposal.introductionMessage || "", proposal);
  const signature = fillName(proposal.signature || "", proposal);
  const moveFlower = (id: string, x: number, y: number) => {
    if (!onFlowersChange) return;
    onFlowersChange(decorations.map((decoration) => decoration.id === id
      ? { ...decoration, x: Math.max(5, Math.min(95, x)), y: Math.max(5, Math.min(95, y)) }
      : decoration));
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current?.pointerId !== event.pointerId || !stageRef.current) return;
    const bounds = stageRef.current.getBoundingClientRect();
    const x = Math.max(5, Math.min(95, ((event.clientX - bounds.left) / bounds.width) * 100));
    const y = Math.max(5, Math.min(95, ((event.clientY - bounds.top) / bounds.height) * 100));
    dragging.current = { ...dragging.current, x, y };
    setDragPosition({ id: dragging.current.id, x, y });
  };

  const finishDrag = () => {
    const position = dragging.current;
    dragging.current = null;
    setDragPosition(null);
    if (position && onFlowersChange) {
      onFlowersChange(decorations.map((decoration) => decoration.id === position.id
        ? { ...decoration, x: position.x, y: position.y }
        : decoration));
    }
  };

  const handleFlowerKeyDown = (event: KeyboardEvent<HTMLButtonElement>, decoration: FloralDecoration) => {
    const step = event.shiftKey ? 5 : 2;
    const offsets: Record<string, [number, number]> = {
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
    };
    const offset = offsets[event.key];
    if (!offset) return;
    event.preventDefault();
    moveFlower(decoration.id, decoration.x + offset[0], decoration.y + offset[1]);
  };

  return <section className="proposal-letter-layout" aria-label="Proposal letter">
    <div className="proposal-letter-page" ref={stageRef} onPointerMove={handlePointerMove} onPointerUp={finishDrag} onPointerCancel={finishDrag}>
      <img className="proposal-letter-art" src={templateImage} alt="" aria-hidden="true" draggable={false} />
      <div className="proposal-letter-copy">
        <h1 className={title.length > 70 ? "is-long" : ""}>{title}</h1>
        <p className="proposal-letter-recipient">{proposal.recipientName || "you"}</p>
        {message && <p className={`proposal-letter-message${message.length > 360 ? " is-long" : message.length > 180 ? " is-medium" : ""}`}>{message}</p>}
        <p className="proposal-letter-signature">{signature}<br /><strong>{proposal.senderName}</strong></p>
      </div>
      {decorations.map((decoration) => {
        const flower = proposalFlowerOptions.find((option) => option.id === decoration.flower);
        if (!flower) return null;
        const position = dragPosition?.id === decoration.id ? dragPosition : decoration;
        return <div className="proposal-flower-sticker" key={decoration.id} style={{ left: `${position.x}%`, top: `${position.y}%` } as CSSProperties}>
          <button
            type="button"
            className="proposal-flower-drag"
            aria-label={`${flower.label} flower. Use arrow keys to reposition.`}
            aria-hidden={!preview}
            tabIndex={preview ? 0 : -1}
            onPointerDown={preview ? (event) => {
              dragging.current = { id: decoration.id, pointerId: event.pointerId, x: decoration.x, y: decoration.y };
              event.currentTarget.setPointerCapture(event.pointerId);
            } : undefined}
            onKeyDown={preview ? (event) => handleFlowerKeyDown(event, decoration) : undefined}
          >
            <img src={flower.image} alt="" draggable={false} />
          </button>
          {preview && onFlowersChange && <button type="button" className="proposal-flower-remove" aria-label={`Remove ${flower.label}`} onClick={() => onFlowersChange(decorations.filter((item) => item.id !== decoration.id))}>×</button>}
        </div>;
      })}
    </div>
    {children}
    {photos.length > 0 && <div className="proposal-memory-frames" aria-label="Memory photos">
      {photos.slice(0, 4).map((photo, index) => <figure className="proposal-memory-frame" key={`${photo}-${index}`}>
        <img src={photo} alt={proposal.photoAlt || `Memory photo ${index + 1}`} loading="lazy" style={{ objectPosition: `${proposal.photoFocusX ?? 50}% ${proposal.photoFocusY ?? 50}%` }} />
      </figure>)}
    </div>}
  </section>;
}

"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";

export function LandingQuestion({ index, question, answer }: { index: number; question: string; answer: string }) {
  const [expanded, setExpanded] = useState<boolean>();
  const id = `landing-faq-answer-${index}`;
  return <details name="landing-faq" open={index === 0} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary aria-controls={id} aria-expanded={expanded}>{question}
      <Plus className="landing-faq-plus" aria-hidden="true" />
      <Minus className="landing-faq-minus" aria-hidden="true" />
    </summary>
    <p id={id}>{answer}</p>
  </details>;
}

import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { format } from "date-fns";
import { type Meeting } from "../services/db";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function exportMeetingToTxt(meeting: Meeting) {
  const text = `
Title: ${meeting.title}
Date: ${format(meeting.date, 'PPpp')}
Duration: ${Math.floor(meeting.duration / 60)}m ${meeting.duration % 60}s
Participants: ${meeting.participants.join(', ')}
Context: ${meeting.context || 'N/A'}
Dialect: ${meeting.dialect || 'N/A'}
Model: ${meeting.model || 'Standard'}

--- SUMMARY ---
${meeting.summary || 'No summary available.'}

--- NOTES ---
${meeting.notes || 'No notes available.'}

--- TRANSCRIPT ---
${meeting.transcript || 'No transcript available.'}
  `.trim();

  const blob = new Blob([text], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${meeting.title.replace(/\s+/g, '_')}_transcript.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

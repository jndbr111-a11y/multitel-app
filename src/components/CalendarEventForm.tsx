import { useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from '../lib/i18n';

interface CalendarEventFormProps {
  onClose: () => void;
  onSubmit: (event: any) => void;
  initialData?: any;
}

export default function CalendarEventForm({ onClose, onSubmit, initialData }: CalendarEventFormProps) {
  const [summary, setSummary] = useState(initialData?.summary || '');
  const [start, setStart] = useState(initialData?.start?.dateTime ? initialData.start.dateTime.slice(0, 16) : '');
  const [end, setEnd] = useState(initialData?.end?.dateTime ? initialData.end.dateTime.slice(0, 16) : '');
  const [location, setLocation] = useState(initialData?.location || '');
  const [attendees, setAttendees] = useState(initialData?.attendees?.map((a: any) => a.email).join(', ') || '');
  const { t } = useTranslation();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      summary,
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
      location,
      attendees: attendees.split(',').map((a: string) => a.trim()).filter(Boolean)
    });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-slate-900">{initialData ? 'Edit Event' : 'Create Event'}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700">Summary</label>
            <input type="text" value={summary} onChange={(e) => setSummary(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Start</label>
              <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">End</label>
              <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" required />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Location</label>
            <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Attendees (comma separated)</label>
            <input type="text" value={attendees} onChange={(e) => setAttendees(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <button type="submit" className="w-full bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700">
            {initialData ? 'Update' : 'Create'}
          </button>
        </form>
      </div>
    </div>
  );
}

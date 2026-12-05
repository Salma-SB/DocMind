import { useState, type FormEvent } from "react";
import { Button, ErrorBox, Modal } from "./ui";

export default function ProjectForm({
  open,
  onClose,
  initial,
  title,
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  initial?: { name: string; description: string };
  title: string;
  submitLabel: string;
  onSubmit: (name: string, description: string) => Promise<unknown>;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit(name, description);
      onClose();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="pname">Name</label>
          <input id="pname" className="input" required maxLength={120} placeholder="e.g. Research papers" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div>
          <label className="label" htmlFor="pdesc">
            Description <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <textarea
            id="pdesc"
            className="input resize-none"
            rows={3}
            maxLength={2000}
            placeholder="What kind of documents will this project hold?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <ErrorBox error={error} />
        <div className="-mx-6 -mb-6 mt-2 flex justify-end gap-2 rounded-b-2xl border-t border-slate-100 bg-slate-50/70 px-6 py-4">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>{submitLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}

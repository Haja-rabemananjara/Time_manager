import { FileTextIcon } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { addMonths, formatDay, startOfMonth, today } from "@/lib/day";

import { downloadTimesheet } from "../api";
import { ReportPanel } from "./ReportPanel";

const MONTHS_SHOWN = 12;

type Option = { value: string; label: string };
type Person = { id: string; name: string };

/** The last finished months, newest first: a statement needs a whole month. */
function finishedMonths(): Option[] {
  const current = startOfMonth(today());
  return Array.from({ length: MONTHS_SHOWN }, (_, index) => {
    const first = addMonths(current, -(index + 1));
    return {
      value: first.slice(0, 7),
      label: formatDay(first, { month: "long", year: "numeric" }),
    };
  });
}

function Choice({
  label,
  value,
  options,
  placeholder,
  onChange,
}: Readonly<{
  label: string;
  value: string;
  options: Option[];
  placeholder?: string;
  onChange: (value: string) => void;
}>) {
  const id = useId();
  return (
    <div className="w-full space-y-1.5 sm:w-60">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * Downloads the monthly statement of hours: the viewer's own, or the one of a
 * person of `people` for a manager or an admin.
 */
export function TimesheetPanel({ people }: Readonly<{ people?: Person[] }>) {
  const months = finishedMonths();
  const [month, setMonth] = useState(months[0].value);
  const [personId, setPersonId] = useState("");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  // Someone in two teams has two rows, and one statement.
  const names = new Map(people?.map(({ id, name }) => [id, name]));

  async function download() {
    setPending(true);
    setFailed(false);
    try {
      await downloadTimesheet(month, personId || undefined);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <ReportPanel
      title="Relevé mensuel des heures"
      description="Heures, écart au contrat et absences d'un mois terminé, en PDF. Ce n'est pas un bulletin de paie."
    >
      <div className="flex flex-wrap items-end gap-3">
        {people && (
          <Choice
            label="Collaborateur"
            placeholder="Choisir une personne"
            value={personId}
            options={[...names].map(([value, label]) => ({ value, label }))}
            onChange={setPersonId}
          />
        )}
        <Choice
          label="Mois"
          value={month}
          options={months}
          onChange={setMonth}
        />
        <Button
          disabled={pending || (people !== undefined && !personId)}
          aria-busy={pending}
          onClick={download}
        >
          <FileTextIcon aria-hidden />
          Télécharger le relevé
        </Button>
      </div>
      {failed && (
        <p role="alert" className="mt-3 text-sm text-danger">
          Le relevé n'a pas pu être téléchargé. Réessayez.
        </p>
      )}
    </ReportPanel>
  );
}

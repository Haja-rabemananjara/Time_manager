import { TriangleAlertIcon } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { useReportQuery } from "../hooks/use-report-query";

import { ReportPanel } from "./ReportPanel";
import { ScrollBox } from "./ScrollBox";

type Indicator = "violations" | "gap_hours" | "remote_percent";

/** GET /v1/reports/teams-comparison/?from=&to= */
export type TeamComparison = {
  thresholds: {
    violations: number;
    gap_hours: number;
    remote_percent: number | null;
  };
  teams: {
    team: { id: string; name: string };
    members: number;
    violations: number;
    gap_hours: number | null;
    remote_percent: number | null;
    onsite_percent: number | null;
    alerts: Indicator[];
  }[];
};

const isComplete = (data: TeamComparison) => Array.isArray(data?.teams);

const NUMBER = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

const gap = (value: number | null) =>
  value === null ? "–" : `${value > 0 ? "+" : ""}${NUMBER.format(value)} h`;

const percent = (value: number | null) =>
  value === null ? "–" : `${NUMBER.format(value)} %`;

function thresholdsText({ thresholds }: TeamComparison) {
  const parts = [
    "tout dépassement légal",
    `écart au contrat de plus de ${NUMBER.format(thresholds.gap_hours)} h sur la période`,
  ];
  if (thresholds.remote_percent !== null) {
    parts.push(
      `télétravail au-dessus de ${percent(thresholds.remote_percent)}`,
    );
  }
  return `Alerte si : ${parts.join(" · ")}`;
}

/** A value beyond its threshold is marked by an icon and words, not color alone. */
function Value({ alert, text }: { alert: boolean; text: string }) {
  if (!alert) return <>{text}</>;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-danger">
      <TriangleAlertIcon aria-hidden className="size-3.5" />
      {text}
      <span className="sr-only"> (alerte)</span>
    </span>
  );
}

/** The same indicators side by side for every team, never per person. */
export function TeamComparisonPanel({
  from,
  to,
}: {
  from: string;
  to: string;
}) {
  const state = useReportQuery<TeamComparison>(
    "/v1/reports/teams-comparison/",
    from,
    to,
    undefined,
    true,
    isComplete,
  );

  return (
    <ReportPanel
      title="Comparaison des équipes"
      description={
        state.status === "ready" ? thresholdsText(state.data) : undefined
      }
    >
      {state.status === "loading" && (
        <Skeleton aria-busy="true" className="h-40 w-full rounded-lg" />
      )}
      {state.status === "error" && (
        <p role="alert" className="py-10 text-center text-sm">
          La comparaison n'a pas pu être chargée.
        </p>
      )}
      {state.status === "ready" && (
        <ScrollBox label="Comparaison des équipes, liste défilante">
          <Table aria-label="Indicateurs par équipe">
            <TableHeader>
              <TableRow>
                <TableHead>Équipe</TableHead>
                <TableHead className="text-right">Membres</TableHead>
                <TableHead className="text-right">
                  Dépassements légaux
                </TableHead>
                <TableHead className="text-right">
                  Écart moyen au contrat
                </TableHead>
                <TableHead className="text-right">Télétravail</TableHead>
                <TableHead className="text-right">Confirmé en borne</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.data.teams.map((row) => (
                <TableRow key={row.team.id}>
                  <th scope="row" className="p-2 text-left font-medium">
                    {row.team.name}
                  </th>
                  <TableCell className="text-right tabular-nums">
                    {row.members}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Value
                      alert={row.alerts.includes("violations")}
                      text={String(row.violations)}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Value
                      alert={row.alerts.includes("gap_hours")}
                      text={gap(row.gap_hours)}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Value
                      alert={row.alerts.includes("remote_percent")}
                      text={percent(row.remote_percent)}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {percent(row.onsite_percent)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ScrollBox>
      )}
      {state.status === "ready" && (
        <p className="mt-3 text-xs text-muted-foreground">
          Confirmé en borne : part des jours pointés avec un scan à une borne,
          masquée sous 5 personnes.
        </p>
      )}
    </ReportPanel>
  );
}

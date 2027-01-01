import { CheckIcon, CopyIcon } from "lucide-react";
import { useState } from "react";

import { Notice } from "@/components/shared/Notice";
import { Button } from "@/components/ui/button";

type Props = { codes: string[]; onDone: () => void };

/** The recovery codes, shown once: the server keeps only their hash. */
export function RecoveryCodesPanel({ codes, onDone }: Readonly<Props>) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4">
      <Notice tone="warning" title="Notez ces codes maintenant">
        Ils ne seront plus affichés. Chacun sert une seule fois, si vous n'avez
        plus votre téléphone.
      </Notice>
      <ul
        aria-label="Codes de secours"
        className="grid grid-cols-2 gap-2 rounded-lg border border-border p-4 font-mono text-sm"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => void copy()}>
          {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
          {copied ? "Codes copiés" : "Copier les codes"}
        </Button>
        <Button onClick={onDone}>J'ai noté mes codes</Button>
      </div>
    </div>
  );
}

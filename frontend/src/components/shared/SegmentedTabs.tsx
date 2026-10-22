import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * Segmented control built on the shared Tabs: a muted track with the
 * selected option on a white pill. Radix marks the active tab with
 * `data-state="active"`, so the selected style targets that attribute.
 */
export function SegmentedTabs<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <Tabs value={value} onValueChange={(next) => onChange(next as T)}>
      <TabsList aria-label={label} className="h-auto rounded-lg bg-muted p-1">
        {options.map((option) => (
          <TabsTrigger
            key={option.value}
            value={option.value}
            className="h-8 flex-none rounded-md px-3 text-sm font-normal data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm data-[state=active]:ring-1 data-[state=active]:ring-border"
          >
            {option.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

import type * as React from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { cn } from "@/shared/lib/utils";

/**
 * Settings card (design-system §7 Settings): title + description header,
 * children for the rows/controls. Stack multiple per page with `space-y-6`.
 */
export function SettingsSection({
  title,
  description,
  children,
  className,
  ...props
}: React.ComponentProps<typeof Card> & {
  title: string;
  description?: string;
}) {
  return (
    <Card data-slot="settings-section" className={cn(className)} {...props}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

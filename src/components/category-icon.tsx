import {
  Backpack,
  Cpu,
  Dribbble,
  Footprints,
  Gamepad2,
  Lamp,
  LayoutGrid,
  Package,
  Shirt,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  Shirt,
  Footprints,
  Dribbble,
  Cpu,
  Gamepad2,
  Lamp,
  Backpack,
  Package,
};

export function CategoryIcon({ name, size = 18, className }: { name: string; size?: number; className?: string }) {
  const Icon = ICONS[name] ?? LayoutGrid;
  return <Icon size={size} className={className} aria-hidden />;
}

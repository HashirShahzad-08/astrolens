import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva } from "class-variance-authority"
import { cn } from "@/lib/utils"

// The shadcn/ui Button, restyled to look like AstroLens (see OutlineButton.jsx):
// square corners, a 1px outline, small uppercase label (the "caps" style).
//   variant: "outline" (default) | "solid" (white) | "ghost" (no border)
//   size:    "default" (48 px) | "sm" (40 px on phones, 36 px from 640 px up) | "icon" | "icon-sm"
// Focus uses the site-wide white focus outline from index.css.
const buttonVariants = cva(
  "caps inline-flex shrink-0 items-center justify-center gap-2 rounded-none border whitespace-nowrap transition-colors duration-200 select-none disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // Same look as OutlineButton: white outline, faint black backing for photos behind it.
        outline: "border-fg bg-black/35 text-fg backdrop-blur-sm hover:bg-white/15",
        // Solid white with black text, for the one main action on a screen.
        solid: "border-fg bg-fg text-ink-950 hover:border-fg-muted hover:bg-fg-muted",
        // No border until hovered, for small secondary actions.
        ghost: "border-transparent text-fg hover:bg-white/10",
      },
      size: {
        default: "h-12 px-6",
        sm: "h-10 px-3.5 text-[10.5px] sm:h-9",
        icon: "size-12",
        "icon-sm": "size-10 sm:size-9",
      },
    },
    defaultVariants: {
      variant: "outline",
      size: "default",
    },
  }
)

function Button({ className, variant = "outline", size = "default", ...props }) {
  return <ButtonPrimitive data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

export { Button, buttonVariants }

import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva } from "class-variance-authority"
import { cn } from "@/lib/utils"

// The shadcn/ui Button, restyled to the AstroLens soft look (the shared btn classes in
// index.css, same as OutlineButton.jsx): rounded fill, no outline, small uppercase label.
//   variant: "outline" (default: soft fill) | "solid" (white) | "ghost" (fill only on hover)
//   size:    "default" (48 px) | "sm" (40 px) | "icon" | "icon-sm"
// Focus uses the site-wide focus ring from index.css.
const buttonVariants = cva(
  "caps btn whitespace-nowrap select-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        outline: "btn-secondary",
        solid: "btn-primary",
        ghost: "btn-ghost",
      },
      size: {
        default: "h-12 px-6",
        sm: "px-3.5 text-[10.5px]",
        icon: "size-12 px-0",
        "icon-sm": "size-10 px-0",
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

import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-xl border font-medium transition-colors disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "border-white/10 bg-white/8 text-slate-100 hover:border-white/20 hover:bg-white/12",
        accent:
          "border-amber-400/30 bg-amber-400/12 text-amber-100 hover:border-amber-300/40 hover:bg-amber-300/16",
        ghost:
          "border-transparent bg-transparent text-slate-200 hover:border-white/10 hover:bg-white/8",
        danger:
          "border-red-400/30 bg-red-500/10 text-red-100 hover:border-red-300/40 hover:bg-red-400/16",
      },
      size: {
        sm: "h-9 px-3 text-sm",
        md: "h-10 px-4 text-sm",
        icon: "h-11 w-11 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "md",
    },
  },
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

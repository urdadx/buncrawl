// exa's control shapes, applied to the shared shadcn Button: rectangles with 4px corners,
// 40 tall, 15px medium, colour-only hover.
export const exaButton = {
  base: "h-10 rounded-[4px] px-4 text-[15px] font-medium tracking-[-0.02em] transition-colors duration-150 active:not-aria-[haspopup]:translate-y-0",
  small: "h-8 rounded-[4px] px-3 text-sm font-medium tracking-[-0.02em] transition-colors duration-150 active:not-aria-[haspopup]:translate-y-0",
  primary: "bg-primary text-primary-foreground hover:bg-[#6cc832]",
  quiet: "bg-secondary text-secondary-foreground hover:bg-[#e0ddd9]",
  ink: "bg-foreground text-background hover:bg-[#333]",
  white: "bg-white text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.06)] hover:bg-[#f7f7f6]",
};

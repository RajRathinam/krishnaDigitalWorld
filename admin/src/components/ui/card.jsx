import * as React from "react";
import { cn, hasPaddingClass, hasTextSizeClass } from "@/lib/utils";
// Default padding is p-4 on phones and p-6 from `sm` up. When the caller passes its own padding, the old fixed default is used
// so the caller's classes merge exactly as before (desktop look unchanged).
const Card = React.forwardRef(({ className, ...props }, ref) => (<div ref={ref} className={cn("rounded-lg border bg-card text-card-foreground shadow-sm", className)} {...props}/>));
Card.displayName = "Card";
const CardHeader = React.forwardRef(({ className, ...props }, ref) => (<div ref={ref} className={cn("flex flex-col space-y-1.5", hasPaddingClass(className) ? "p-6" : "p-4 sm:p-6", className)} {...props}/>));
CardHeader.displayName = "CardHeader";
const CardTitle = React.forwardRef(({ className, ...props }, ref) => (<h3 ref={ref} className={cn(hasTextSizeClass(className) ? "text-2xl" : "text-xl sm:text-2xl", "font-semibold leading-none tracking-tight", className)} {...props}/>));
CardTitle.displayName = "CardTitle";
const CardDescription = React.forwardRef(({ className, ...props }, ref) => (<p ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props}/>));
CardDescription.displayName = "CardDescription";
const CardContent = React.forwardRef(({ className, ...props }, ref) => <div ref={ref} className={cn(hasPaddingClass(className) ? "p-6 pt-0" : "p-4 pt-0 sm:p-6 sm:pt-0", className)} {...props}/>);
CardContent.displayName = "CardContent";
const CardFooter = React.forwardRef(({ className, ...props }, ref) => (<div ref={ref} className={cn("flex items-center", hasPaddingClass(className) ? "p-6 pt-0" : "p-4 pt-0 sm:p-6 sm:pt-0", className)} {...props}/>));
CardFooter.displayName = "CardFooter";
export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent };
